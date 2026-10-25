import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {syncBuiltinESMExports} from 'node:module';
import {readDna,MAX_UNPACKED_BYTES,MAX_MARKERS,crc32} from '../src/dnaInput.js';
import {readDnaBytes} from '../src/dnaMemoryInput.js';
const sample=Buffer.from('# MyHeritage build 37\nrsid,chromosome,position,genotype\nrs1,1,100,AG\nrs2,1,200,CT\nrs1,1,100,AG\nrs2,1,200,CC\nrs3,Y,300,A\nrs4,MT,400,G\nrs5,2,500,--\nbad,line\n');
function zip(input,{method=8,name='sample.txt',flags=0,mode=0}={}){
 const data=method===8?zlib.deflateRawSync(input):input,n=Buffer.from(name),local=Buffer.alloc(30),cd=Buffer.alloc(46),end=Buffer.alloc(22),crc=crc32(input);
 local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(method,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(input.length,22);local.writeUInt16LE(n.length,26);
 cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt16LE(flags,8);cd.writeUInt16LE(method,10);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(data.length,20);cd.writeUInt32LE(input.length,24);cd.writeUInt16LE(n.length,28);cd.writeUInt32LE((mode*65536)>>>0,38);
 const central=Buffer.concat([cd,n]);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(local.length+n.length+data.length,16);return Buffer.concat([local,n,data,central,end]);
}
async function compare(bytes,collect=true){const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'dna-memory-test-'));try{const p=path.join(dir,'synthetic');await fsp.writeFile(p,bytes);assert.deepEqual(await readDnaBytes(bytes,{collect}),await readDna(p,{collect}));}finally{await fsp.rm(dir,{recursive:true,force:true});}}
test('RAM reader matches existing TXT/CSV/TSV parser semantics',async()=>{
 for(const bytes of [sample,Buffer.from('# 23andMe hg19\r\nrsid\tchromosome\tposition\tgenotype\r\nrsA\t1\t100\tAA\r\nrsB\tMT\t16000\tG\r\n'),Buffer.from('# Ancestry build 37\nrsid,chromosome,position,allele1,allele2\nrsA,1,100,A,G\n')])await compare(bytes);
 await compare(sample,false);
});
test('RAM ZIP stored/deflate and GZIP match existing reader',async()=>{for(const bytes of [zip(sample,{method:0}),zip(sample),zlib.gzipSync(sample)])await compare(bytes);});
test('caller buffers are preserved on success and rejection',async()=>{for(const bytes of [sample,zip(sample),zlib.gzipSync(sample),Buffer.from('Rar!invalid')]){const before=Buffer.from(bytes);try{await readDnaBytes(bytes,{collect:true});}catch{}assert.deepEqual(bytes,before);}});
test('RAR and malformed/truncated archives fail closed',async()=>{
 await assert.rejects(readDnaBytes(Buffer.from('Rar!unsupported')),e=>e.message==='RAR_UNSUPPORTED'&&e.status===415);
 for(const bytes of [Buffer.from('PK'),zip(sample).subarray(0,-8),Buffer.from([0x1f,0x8b,0,0])])await assert.rejects(readDnaBytes(bytes));
});
test('ZIP CRC, lengths, encryption, symlink, local header and methods are checked',async()=>{
 const original=zip(sample),end=original.length-22,cd=original.readUInt32LE(end+16);
 const badCrc=Buffer.from(original);badCrc.writeUInt32LE(123,14);badCrc.writeUInt32LE(123,cd+16);
 await assert.rejects(readDnaBytes(badCrc),/DNA_ZIP_CRC_MISMATCH/);
 const mismatch=Buffer.from(original);mismatch.writeUInt32LE(sample.length+1,cd+24);
 await assert.rejects(readDnaBytes(mismatch),/DNA_ZIP_INVALID/);
 for(const bytes of [zip(sample,{flags:1}),zip(sample,{mode:0xa000}),zip(sample,{method:12})])await assert.rejects(readDnaBytes(bytes));
 const local=Buffer.from(original);local.writeUInt16LE(0,8);await assert.rejects(readDnaBytes(local),/DNA_ZIP_INVALID/);
 const zip64=Buffer.from(original);zip64.writeUInt32LE(0xffffffff,cd+24);await assert.rejects(readDnaBytes(zip64));
});
test('marker, line and decompression output limits hold',async()=>{
 await assert.rejects(readDnaBytes(sample,{maxMarkers:1}),e=>e.message==='DNA_TOO_MANY_MARKERS'&&e.status===413);
 for(const maxMarkers of [0,-1,MAX_MARKERS+1,Infinity])await assert.rejects(readDnaBytes(sample,{maxMarkers}),/DNA_INVALID_MARKER_LIMIT/);
 await assert.rejects(readDnaBytes(Buffer.from('a'.repeat(1024*1024+1))),/DNA_LINE_TOO_LONG/);
 const huge=Buffer.alloc(MAX_UNPACKED_BYTES+1,65),packed=zlib.gzipSync(huge);huge.fill(0);
 await assert.rejects(readDnaBytes(packed),e=>e.message==='DNA_FILE_TOO_LARGE'&&e.status===413);
 const bomb=zip(sample),cd=bomb.readUInt32LE(bomb.length-6);bomb.writeUInt32LE(1,22);bomb.writeUInt32LE(1,cd+24);
 await assert.rejects(readDnaBytes(bomb),e=>e.message==='DNA_FILE_TOO_LARGE'&&e.status===413);
});
test('memory path does not invoke filesystem APIs for TXT, ZIP or GZIP',async()=>{
 const names=['open','openSync','writeFile','writeFileSync','createWriteStream','createReadStream','mkdtemp','mkdtempSync'],saved=[];
 for(const obj of [fs,fsp])for(const name of names)if(typeof obj[name]==='function'){saved.push([obj,name,obj[name]]);obj[name]=()=>{throw new Error('UNEXPECTED_FILESYSTEM_'+name);};}
 syncBuiltinESMExports();
 try{for(const bytes of [sample,zip(sample),zlib.gzipSync(sample)])assert.ok((await readDnaBytes(bytes,{collect:true})).totalSnps>0);}finally{for(const [obj,name,fn] of saved)obj[name]=fn;syncBuiltinESMExports();}
});

test('separate decompressed plaintext is zeroed on success and parse failure',async()=>{
 const captured=[],saved={gunzip:zlib.gunzip,inflateRaw:zlib.inflateRaw};
 for(const name of Object.keys(saved))zlib[name]=(input,options,done)=>saved[name](input,options,(error,output)=>{if(output)captured.push(output);done(error,output);});
 try{
  const {readDnaBytes:readFresh}=await import('../src/dnaMemoryInput.js?wipe-test');
  for(const bytes of [zlib.gzipSync(sample),zip(sample)]){
   const copy=Buffer.from(bytes);await readFresh(bytes);assert.deepEqual(bytes,copy);
   await assert.rejects(readFresh(bytes,{maxMarkers:1}),/DNA_TOO_MANY_MARKERS/);
  }
  assert.equal(captured.length,4);for(const output of captured)assert.ok(output.every(value=>value===0));
 }finally{Object.assign(zlib,saved);}
});
