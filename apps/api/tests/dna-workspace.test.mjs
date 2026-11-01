import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { writeEncryptedFile } from '../src/dnaVault.js';
import { startDnaTestKms } from './helpers/dnaTestKms.mjs';
async function protect(file) { const context = { documentId: crypto.randomUUID(), ownerId: 'synthetic-owner', kind: 'raw' }; const output = file + '.enc'; const bytes = await fs.readFile(file); try { await writeEncryptedFile(output, bytes, context); } finally { bytes.fill(0); } return { path: output, context }; }
import { readDna, scanDna, detectBuild, extractDnaInput, crc32 } from '../src/dnaInput.js';
import { recordsToBuffer } from '../src/dnaGenotypes.js';
import { compareGenotypeStores } from '../src/dnaMatcher.js';
import { calculateDnaPair } from '../src/dnaWorker.js';
import { runDnaJob } from '../src/dnaJobs.js';
import { isGeneticMapAvailable } from '../src/geneticMap.js';

async function fixture(t, content, suffix = '.txt') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'test' + suffix);
  await fs.writeFile(file, content); return file;
}
const marker = (pos, code = 9, chr = 1) => ({ chr, pos, code });
const sequence = (count, start = 1000000, step = 50000) => Array.from({ length: count }, (_, i) => marker(start + i * step));
function zip(content, name = 'nested/data.txt', method = 8, claimedSize = content.length) {
  const body = method === 8 ? zlib.deflateRawSync(content) : content;
  const filename = Buffer.from(name), local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc32(content), 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(claimedSize, 22); local.writeUInt16LE(filename.length, 26);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 6); central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc32(content), 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(claimedSize, 24); central.writeUInt16LE(filename.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + filename.length, 12); end.writeUInt32LE(local.length + filename.length + body.length, 16);
  return Buffer.concat([local, filename, body, central, filename, end]);
}
test('build detection accepts explicit build/GRCh/hg declarations', () => {
  for (const text of ['# build 37', '# GRCh37', '# hg19']) assert.equal(detectBuild(text), '37');
  assert.equal(detectBuild('# date 2026-10-24'), null);
  assert.equal(detectBuild('# hg38'), '38');
});
test('4/5 columns, MT/Y, no calls, duplicate and conflicting genotypes', async t => {
  const file = await fixture(t, '# AncestryDNA\n# build 37\nrsid\tchromosome\tposition\tallele1\tallele2\nrs1\t1\t100\tA\tG\nrs1\t1\t100\tG\tA\nrs2\t1\t200\tA\tA\nrs2\t1\t200\tG\tG\nrs3\t1\t300\t0\t0\nrsY\t24\t500\tA\tA\nrsM\t26\t600\tC\tC\nrsPAR\t25\t700\tA\tA\n');
  const r = await readDna(file, { collect: true });
  assert.equal(r.vendor, 'AncestryDNA'); assert.equal(r.genomeBuild, '37');
  assert.equal(r.records.length, 1); assert.equal(r.records[0].pos, 100);
  assert.equal(r.duplicates, 2); assert.equal(r.conflicts, 1); assert.equal(r.noCalls, 1);
  assert.equal(r.yCalled, 1); assert.equal(r.mtCalled, 1);
});
test('quoted CSV and haploid MT are read without adding MT to autosomes', async t => {
  const file = await fixture(t, '# 23andMe build 37\n"rs1","1","100","AG"\n"rs2","MT","16569","A"\n"rs3","MT","16570","A"');
  const r = await readDna(file, { collect: true });
  assert.equal(r.records.length, 1); assert.equal(r.mtCalled, 1); assert.equal(r.malformed, 1);
});
test('contradictory build declarations stay unknown', async t => {
  const file = await fixture(t, '# build37\n# build38\nrs1,1,100,AA');
  const r = await readDna(file); assert.equal(r.genomeBuild, null); assert.equal(r.buildConflict, true);
});
test('marker limit is enforced while scanning', async t => {
  const file = await fixture(t, 'a,1,10,AA\nb,1,20,AA\nc,1,30,AA');
  await assert.rejects(scanDna(file, { maxMarkers: 2 }), /DNA_TOO_MANY_MARKERS/);
});
test('gzip and ZIP32 work cross-platform and clean temporary extraction', async t => {
  const content = Buffer.from('# build37\nrs1,1,100,AA\n');
  for (const [bytes, suffix] of [[zlib.gzipSync(content), '.gz'], [zip(content), '.zip'], [zip(content, '../../outside.txt', 0), '.zip']]) {
    const file = await fixture(t, bytes, suffix);
    const r = await readDna(file, { collect: true }); assert.equal(r.records.length, 1);
    const unpacked = await extractDnaInput(file);
    assert.equal(path.basename(unpacked.filePath), 'data.txt');
    assert.equal(path.dirname(unpacked.filePath), unpacked.workDir);
    await fs.rm(unpacked.workDir, { recursive: true, force: true });
  }
});
test('oversized or forged ZIP sizes and unsupported RAR are rejected', async t => {
  const big = await fixture(t, zip(Buffer.from('x'), 'data.txt', 8, 101 * 1024 * 1024), '.zip');
  await assert.rejects(readDna(big), /DNA_FILE_TOO_LARGE/);
  const forged = await fixture(t, zip(Buffer.from('rs1,1,100,AA'), 'data.txt', 8, 1), '.zip');
  await assert.rejects(readDna(forged), /DNA_FILE_TOO_LARGE|DNA_ZIP_INVALID/);
  const rar = await fixture(t, Buffer.from('Rar!1234'), '.rar');
  await assert.rejects(readDna(rar), /RAR_UNSUPPORTED/);
});
test('ZIP CRC mismatch is rejected', async t => {
  const bytes = zip(Buffer.from('# build37\nrs1,1,100,AA'));
  const central = bytes.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  bytes.writeUInt32LE(12345, central + 16);
  await assert.rejects(readDna(await fixture(t, bytes, '.zip')), /DNA_ZIP_CRC_MISMATCH/);
});
test('missing input produces a controlled read failure', async t => {
  const file = await fixture(t, '');
  await fs.rm(file); await assert.rejects(readDna(file), /ENOENT/);
});
test('empty, missing-only and Y-only files have no autosomal records', async t => {
  for (const text of ['', '# build37\na,1,100,--', '# build37\ny,Y,100,A']) {
    const r = await readDna(await fixture(t, text), { collect: true }); assert.equal(r.records.length, 0);
  }
});
test('matcher rejects truncated binary and 399 identical markers cannot pass', () => {
  assert.throws(() => compareGenotypeStores(Buffer.alloc(7), Buffer.alloc(6)), /INVALID_GENOTYPE_STORE/);
  const b = recordsToBuffer(sequence(399)); assert.equal(compareGenotypeStores(b, b).segmentCount, 0);
});
test('400 dense matching markers pass the count threshold and comparison is symmetric', () => {
  const a = recordsToBuffer(sequence(400)), b = recordsToBuffer(sequence(410));
  const ab = compareGenotypeStores(a, b), ba = compareGenotypeStores(b, a);
  assert.ok(ab.segmentCount > 0); assert.deepEqual(ab, ba);
  assert.ok(Math.abs(ab.totalCm - ab.segments.reduce((n, s) => n + s.cm, 0)) <= 0.01);
});
test('700 markers below 7 cM do not become a segment', () => {
  const b = recordsToBuffer(sequence(700, 10000000, 1)); assert.equal(compareGenotypeStores(b, b).segmentCount, 0);
});
test('a gap above 1 Mb cannot bridge two sparse islands', () => {
  const second = 150000000;
  const b = recordsToBuffer([...sequence(450, 1000000, 25000), ...sequence(450, second, 25000)]);
  assert.equal(compareGenotypeStores(b, b).segmentCount, 2);
  const c = recordsToBuffer([...sequence(300, 1000000, 25000), ...sequence(300, 150000000, 25000)]);
  assert.equal(compareGenotypeStores(c, c).segmentCount, 0);
});
test('chromosome changes never join segments', () => {
  const half = n => [...sequence(n), ...sequence(n).map(x => ({ ...x, chr: 2 }))];
  const joined = recordsToBuffer(half(200)); assert.equal(compareGenotypeStores(joined, joined).segmentCount, 0);
  const separate = recordsToBuffer(half(400)); assert.equal(compareGenotypeStores(separate, separate).segmentCount, 2);
});
test('isolated mismatches separated by clean stretches of at least 50 identical markers do not close the segment, adjacent ones do', () => {
  const a = sequence(703), b = a.map(r => ({ ...r }));
  b[300].code = 36; b[400].code = 36; b[500].code = 36;
  const isolated = compareGenotypeStores(recordsToBuffer(a), recordsToBuffer(b));
  assert.equal(isolated.segmentCount, 1); assert.equal(isolated.segments[0].snps, 700);
  const c = a.map(r => ({ ...r })); c[200].code = 36; c[201].code = 36;
  const adjacent = compareGenotypeStores(recordsToBuffer(a), recordsToBuffer(c));
  assert.equal(adjacent.segmentCount, 1); assert.equal(adjacent.segments[0].snps, 501);
});
test('worker refuses unknown, mismatched and unsupported builds', async t => {
  const kms = await startDnaTestKms(); t.after(() => kms.close());
  assert.equal(isGeneticMapAvailable(), true);
  const file = await fixture(t, '# build37\na,1,100,AA');
  const unknown = await fixture(t, 'a,1,100,AA');
  const v38 = await fixture(t, '# build38\na,1,100,AA');
  const [a,b,c] = await Promise.all([protect(file), protect(unknown), protect(v38)]);
  await assert.rejects(calculateDnaPair([a.path, b.path], [a.context, b.context]), /UNKNOWN_BUILD/);
  await assert.rejects(calculateDnaPair([a.path, c.path], [a.context, c.context]), /BUILD_MISMATCH/);
  await assert.rejects(calculateDnaPair([c.path, c.path], [c.context, c.context]), /UNSUPPORTED_BUILD/);
});
test('worker performs a real comparison in a thread; concurrent request is controlled', async t => {
  const kms = await startDnaTestKms(); t.after(() => kms.close());
  const raw = '# build37\n' + sequence(710).map((r, i) => 'rs' + i + ',1,' + r.pos + ',AA').join('\n');
  const file = await fixture(t, raw);
  const source = await protect(file);
  const job = runDnaJob([source.path, source.path], undefined, [source.context, source.context]);
  await assert.rejects(runDnaJob([source.path, source.path], undefined, [source.context, source.context]), /DNA_BUSY/);
  const r = await job; assert.ok(r.segmentCount > 0); assert.equal(r.method, 'HIR_STITCH_V3');
  assert.ok(r.chromosomeSpans[1] > 0); assert.equal(r.genomeBuild, '37');
});
