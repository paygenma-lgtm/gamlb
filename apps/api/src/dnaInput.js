import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MAX_UNPACKED_BYTES = 100 * 1024 * 1024;
export const MAX_MARKERS = 1500000;
function failure(code, status = 422) { return Object.assign(new Error(code), { status }); }
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const value of bytes) crc = CRC_TABLE[(crc ^ value) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function limiter(max, expectedCrc = null) {
  let size = 0, crc = 0xffffffff;
  return new Transform({ transform(chunk, encoding, done) {
    size += chunk.length;
    if (expectedCrc !== null) for (const value of chunk) crc = CRC_TABLE[(crc ^ value) & 255] ^ (crc >>> 8);
    done(size > max ? failure('DNA_FILE_TOO_LARGE', 413) : null, chunk);
  }, flush(done) {
    done(expectedCrc !== null && ((crc ^ 0xffffffff) >>> 0) !== expectedCrc ? failure('DNA_ZIP_CRC_MISMATCH') : null);
  } });
}
export async function detectDnaContainer(filePath) {
  const h = await fsp.open(filePath, 'r');
  try {
    const b = Buffer.alloc(8); await h.read(b, 0, 8, 0);
    if (b.readUInt32LE(0) === 0x04034b50) return 'zip';
    if (b.subarray(0, 4).toString('latin1') === 'Rar!') return 'rar';
    return b[0] === 0x1f && b[1] === 0x8b ? 'gzip' : 'plain';
  } finally { await h.close(); }
}
// ZIP32: read the central directory, then stream only one data entry to a fixed
// filename. Archive paths are never used as extraction destinations.
async function zipEntry(filePath) {
  const h = await fsp.open(filePath, 'r');
  try {
    const size = (await h.stat()).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    await h.read(tail, 0, tail.length, size - tail.length);
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) { e = i; break; }
    }
    if (e < 0 || tail.readUInt16LE(e + 4) || tail.readUInt16LE(e + 6)) throw failure('DNA_ZIP_UNSUPPORTED');
    const count = tail.readUInt16LE(e + 10), length = tail.readUInt32LE(e + 12), offset = tail.readUInt32LE(e + 16);
    if (!count || count > 256 || length > 1024 * 1024 || offset + length > size || offset === 0xffffffff) throw failure('DNA_ZIP_UNSUPPORTED');
    const cd = Buffer.alloc(length); await h.read(cd, 0, length, offset);
    const entries = []; let at = 0, total = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > cd.length || cd.readUInt32LE(at) !== 0x02014b50) throw failure('DNA_ZIP_INVALID');
      const flags = cd.readUInt16LE(at + 8), method = cd.readUInt16LE(at + 10);
      const compressed = cd.readUInt32LE(at + 20), unpacked = cd.readUInt32LE(at + 24);
      const nl = cd.readUInt16LE(at + 28), xl = cd.readUInt16LE(at + 30), cl = cd.readUInt16LE(at + 32);
      const local = cd.readUInt32LE(at + 42), mode = cd.readUInt32LE(at + 38) >>> 16;
      if (at + 46 + nl + xl + cl > cd.length) throw failure('DNA_ZIP_INVALID');
      const name = cd.subarray(at + 46, at + 46 + nl).toString('utf8');
      total += unpacked;
      if (total > MAX_UNPACKED_BYTES || compressed === 0xffffffff || unpacked === 0xffffffff) throw failure('DNA_FILE_TOO_LARGE', 413);
      if ((flags & 1) || (mode & 0xf000) === 0xa000) throw failure('DNA_ZIP_UNSUPPORTED');
      if (!name.endsWith('/') && !name.includes('__MACOSX') && /\.(txt|csv|tsv)$/i.test(name)) entries.push({ name, method, compressed, unpacked, local, crc: cd.readUInt32LE(at + 16) });
      at += 46 + nl + xl + cl;
    }
    entries.sort((a, b) => b.unpacked - a.unpacked);
    const item = entries[0];
    if (!item || ![0, 8].includes(item.method) || !item.compressed) throw failure('DNA_ZIP_NO_DATA');
    const header = Buffer.alloc(30); await h.read(header, 0, 30, item.local);
    if (header.readUInt32LE(0) !== 0x04034b50 || header.readUInt16LE(8) !== item.method || (header.readUInt16LE(6) & 1)) throw failure('DNA_ZIP_INVALID');
    item.start = item.local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    if (item.start + item.compressed > offset) throw failure('DNA_ZIP_INVALID');
    return item;
  } finally { await h.close(); }
}
export async function extractDnaInput(filePath) {
  const container = await detectDnaContainer(filePath);
  if (container === 'rar') throw failure('RAR_UNSUPPORTED', 415);
  if (container === 'plain') {
    if ((await fsp.stat(filePath)).size > MAX_UNPACKED_BYTES) throw failure('DNA_FILE_TOO_LARGE', 413);
    return { filePath, workDir: null, container };
  }
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-'));
  try {
    const out = path.join(workDir, 'data.txt');
    if (container === 'gzip') await pipeline(fs.createReadStream(filePath), zlib.createGunzip(), limiter(MAX_UNPACKED_BYTES), fs.createWriteStream(out));
    else {
      const entry = await zipEntry(filePath);
      const source = fs.createReadStream(filePath, { start: entry.start, end: entry.start + entry.compressed - 1 });
      const streams = entry.method === 8 ? [source, zlib.createInflateRaw()] : [source];
      await pipeline(...streams, limiter(Math.min(MAX_UNPACKED_BYTES, entry.unpacked), entry.crc), fs.createWriteStream(out));
      if ((await fsp.stat(out)).size !== entry.unpacked) throw failure('DNA_ZIP_INVALID');
    }
    return { filePath: out, workDir, container };
  } catch (e) { await fsp.rm(workDir, { recursive: true, force: true }); throw e; }
}
const ALLELES = { A: 1, C: 2, G: 3, T: 4 };
export function encodeGenotype(raw) {
  const g = String(raw || '').toUpperCase();
  if (g.length !== 2 || !ALLELES[g[0]] || !ALLELES[g[1]]) return 0;
  return Math.min(ALLELES[g[0]], ALLELES[g[1]]) * 8 + Math.max(ALLELES[g[0]], ALLELES[g[1]]);
}
export function detectBuild(line) {
  const m = line.match(/(?:build|grch|assembly)[\s:_-]*(36|37|38)\b|\bhg(18|19|38)\b/i);
  return !m ? null : m[1] || ({ 18: '36', 19: '37', 38: '38' })[m[2]];
}
function vendor(text) {
  for (const [pattern, name] of [[/23andme/i, '23andMe'], [/ancestry/i, 'AncestryDNA'], [/myheritage/i, 'MyHeritage'], [/family.?tree.?dna|ftdna/i, 'FamilyTreeDNA'], [/living.?dna/i, 'LivingDNA']]) if (pattern.test(text)) return name;
  return null;
}
export async function scanDna(filePath, { collect = false, maxMarkers = MAX_MARKERS } = {}) {
  const source = fs.createReadStream(filePath);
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
export async function readDna(filePath, options) {
  const unpacked = await extractDnaInput(filePath);
  try { return { ...await scanDna(unpacked.filePath, options), container: unpacked.container }; }
  finally { if (unpacked.workDir) await fsp.rm(unpacked.workDir, { recursive: true, force: true }); }
}
