import zlib from 'node:zlib';
import {promisify} from 'node:util';
import readline from 'node:readline';
import {Readable,Transform} from 'node:stream';
import {MAX_UNPACKED_BYTES,MAX_MARKERS,crc32,detectBuild,encodeGenotype} from './dnaInput.js';
const inflate=promisify(zlib.inflateRaw), gunzip=promisify(zlib.gunzip);
function failure(code,status=422){return Object.assign(new Error(code),{status});}
function limiter(max){let size=0;return new Transform({transform(chunk,encoding,done){size+=chunk.length;done(size>max?failure('DNA_FILE_TOO_LARGE',413):null,chunk);}});}
function zipData(bytes){
 const size=bytes.length;let e=-1;
 for(let i=size-22;i>=Math.max(0,size-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===size){e=i;break;}
 if(e<0||bytes.readUInt16LE(e+4)||bytes.readUInt16LE(e+6))throw failure('DNA_ZIP_UNSUPPORTED');
 const count=bytes.readUInt16LE(e+10),length=bytes.readUInt32LE(e+12),offset=bytes.readUInt32LE(e+16);
 if(!count||count>256||bytes.readUInt16LE(e+8)!==count||length>1024*1024||offset+length!==e||offset===0xffffffff)throw failure('DNA_ZIP_UNSUPPORTED');
 const cd=bytes.subarray(offset,offset+length),entries=[];let at=0,total=0;
 for(let i=0;i<count;i++){
  if(at+46>cd.length||cd.readUInt32LE(at)!==0x02014b50)throw failure('DNA_ZIP_INVALID');
  const flags=cd.readUInt16LE(at+8),method=cd.readUInt16LE(at+10),crc=cd.readUInt32LE(at+16),compressed=cd.readUInt32LE(at+20),unpacked=cd.readUInt32LE(at+24),nl=cd.readUInt16LE(at+28),xl=cd.readUInt16LE(at+30),cl=cd.readUInt16LE(at+32),local=cd.readUInt32LE(at+42),mode=cd.readUInt32LE(at+38)>>>16;
  if(at+46+nl+xl+cl>cd.length)throw failure('DNA_ZIP_INVALID');
  const name=cd.subarray(at+46,at+46+nl).toString('utf8');total+=unpacked;
  if(total>MAX_UNPACKED_BYTES||compressed===0xffffffff||unpacked===0xffffffff||local===0xffffffff)throw failure('DNA_FILE_TOO_LARGE',413);
  if((flags&1)||(mode&0xf000)===0xa000||cd.readUInt16LE(at+34))throw failure('DNA_ZIP_UNSUPPORTED');
  let ex=at+46+nl,end=ex+xl;while(ex<end){if(ex+4>end)throw failure('DNA_ZIP_INVALID');const tag=cd.readUInt16LE(ex),len=cd.readUInt16LE(ex+2);if(tag===1)throw failure('DNA_ZIP_UNSUPPORTED');ex+=4+len;if(ex>end)throw failure('DNA_ZIP_INVALID');}
  if(!name.endsWith('/')&&!name.includes('__MACOSX')&&/\.(txt|csv|tsv)$/i.test(name))entries.push({flags,method,crc,compressed,unpacked,local,name});
  at+=46+nl+xl+cl;
 }
 if(at!==cd.length)throw failure('DNA_ZIP_INVALID');entries.sort((a,b)=>b.unpacked-a.unpacked);const item=entries[0];
 if(!item||![0,8].includes(item.method)||!item.compressed)throw failure('DNA_ZIP_NO_DATA');
 const p=item.local;if(p+30>offset||bytes.readUInt32LE(p)!==0x04034b50||bytes.readUInt16LE(p+8)!==item.method||bytes.readUInt16LE(p+6)!==item.flags)throw failure('DNA_ZIP_INVALID');
 const nl=bytes.readUInt16LE(p+26),xl=bytes.readUInt16LE(p+28),start=p+30+nl+xl;
 if(start+item.compressed>offset||bytes.subarray(p+30,p+30+nl).toString('utf8')!==item.name)throw failure('DNA_ZIP_INVALID');
 if(!(item.flags&8)&&(bytes.readUInt32LE(p+14)!==item.crc||bytes.readUInt32LE(p+18)!==item.compressed||bytes.readUInt32LE(p+22)!==item.unpacked))throw failure('DNA_ZIP_INVALID');
 return {...item,data:bytes.subarray(start,start+item.compressed)};
}
function vendor(text) {
  for (const [pattern, name] of [[/23andme/i, '23andMe'], [/ancestry/i, 'AncestryDNA'], [/myheritage/i, 'MyHeritage'], [/family.?tree.?dna|ftdna/i, 'FamilyTreeDNA'], [/living.?dna/i, 'LivingDNA']]) if (pattern.test(text)) return name;
  return null;
}
async function scanBytes(buffer, { collect = false, maxMarkers = MAX_MARKERS } = {}) {
  const source = Readable.from([buffer]);
  const input = source.pipe(limiter(MAX_UNPACKED_BYTES));
  source.on('error', error => input.destroy(error));
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const calls = new Map();
  const stats = { vendor: null, genomeBuild: null, buildConflict: false, totalSnps: 0, ySnps: 0, yCalled: 0, mtSnps: 0, mtCalled: 0, malformed: 0, noCalls: 0, duplicates: 0, conflicts: 0, sampleY: [] };
  let headers = '';
  try {
    for await (const raw of rl) {
      if (raw.length > 1024 * 1024) throw failure('DNA_LINE_TOO_LONG', 413);
      const line = raw.replace(/^\uFEFF/, '').trim();
      if (!line) continue;
      if (line.startsWith('#')) {
        if (headers.length < 64000) headers += line + '\n';
        const build = detectBuild(line);
        if (build && stats.genomeBuild && build !== stats.genomeBuild) stats.buildConflict = true;
        if (build) stats.genomeBuild = build;
        continue;
      }
      const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map(c => c.trim().replace(/^"(.*)"$/, '$1'));
      if (/^(rsid|rs id|snp|identifier)$/i.test(cells[0])) continue;
      if (cells.length !== 4 && cells.length !== 5) { stats.malformed++; continue; }
      const chrText = cells[1].replace(/^chr/i, '').toUpperCase();
      const chr = /^(M|MT|26)$/.test(chrText) ? 'MT' : /^(Y|24)$/.test(chrText) ? 'Y' : Number(chrText);
      const pos = Number(cells[2]);
      if (!Number.isInteger(pos) || pos < 1 || pos > 300000000 || (chr === 'MT' && pos > 16569)) { stats.malformed++; continue; }
      stats.totalSnps++;
      if (stats.totalSnps > maxMarkers) throw failure('DNA_TOO_MANY_MARKERS', 413);
      const g = (cells.length === 5 ? cells[3] + cells[4] : cells[3]).toUpperCase();
      const called = /^[ACGT]{1,2}$/.test(g);
      if (!called) stats.noCalls++;
      if (chr === 'Y') {
        stats.ySnps++; if (called) stats.yCalled++;
        if (called && stats.sampleY.length < 5) stats.sampleY.push({ rsid: cells[0], position: cells[2], genotype: g });
      }
      if (chr === 'MT') { stats.mtSnps++; if (called) stats.mtCalled++; }
      if (!collect || !Number.isInteger(chr) || chr < 1 || chr > 22) continue;
      const code = encodeGenotype(g);
      if (!code) continue;
      const key = chr * 4294967296 + pos;
      if (calls.has(key)) {
        stats.duplicates++;
        if (calls.get(key) !== code && calls.get(key) !== 0) { stats.conflicts++; calls.set(key, 0); }
      } else calls.set(key, code);
    }
  } finally { rl.close(); input.destroy(); source.destroy(); }
  stats.vendor = vendor(headers);
  if (stats.buildConflict) stats.genomeBuild = null;
  const records = collect ? [...calls].filter(([, code]) => code !== 0).map(([key, code]) => ({ chr: Math.floor(key / 4294967296), pos: key % 4294967296, code })).sort((a, b) => a.chr - b.chr || a.pos - b.pos) : [];
  return { ...stats, records };
}

// The caller owns input. Wipe only the separately allocated plaintext.
export async function readDnaBytes(buffer,{collect=false,maxMarkers=MAX_MARKERS}={}){
 if(!Buffer.isBuffer(buffer))throw new TypeError('DNA_BUFFER_REQUIRED');
 if(!Number.isInteger(maxMarkers)||maxMarkers<1||maxMarkers>MAX_MARKERS)throw failure('DNA_INVALID_MARKER_LIMIT',400);
 if(buffer.length>MAX_UNPACKED_BYTES)throw failure('DNA_FILE_TOO_LARGE',413);
 let plain=buffer,allocated=false,container='plain';
 try{
  if(buffer.subarray(0,4).toString('latin1')==='Rar!')throw failure('RAR_UNSUPPORTED',415);
  if(buffer[0]===0x50&&buffer[1]===0x4b){container='zip';const item=zipData(buffer);if(item.method===8){plain=await inflate(item.data,{maxOutputLength:Math.min(MAX_UNPACKED_BYTES,Math.max(1,item.unpacked))});allocated=true;}else{plain=Buffer.from(item.data);allocated=true;}if(plain.length!==item.unpacked)throw failure('DNA_ZIP_INVALID');if(crc32(plain)!==item.crc)throw failure('DNA_ZIP_CRC_MISMATCH');}
  else if(buffer[0]===0x1f&&buffer[1]===0x8b){container='gzip';plain=await gunzip(buffer,{maxOutputLength:MAX_UNPACKED_BYTES});allocated=true;}
  return {...await scanBytes(plain,{collect,maxMarkers}),container};
 }catch(error){if(error.code==='ERR_BUFFER_TOO_LARGE')throw failure('DNA_FILE_TOO_LARGE',413);throw error;}finally{if(allocated)plain.fill(0);}
}
