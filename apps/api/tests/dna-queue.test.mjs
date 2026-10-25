import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDnaQueue } from '../src/dnaQueue.js';
import { buildProtectedGenotypeStore, readProtectedGenotypeStore } from '../src/dnaProtectedGenotypes.js';
import { writeEncryptedFile } from '../src/dnaVault.js';
import { startDnaTestKms } from './helpers/dnaTestKms.mjs';

async function setup(t, options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-queue-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const main = { id: 'main', raw_file_document_id: 'doc-main', share_for_matching: true, created_by: 'owner', tree_id: 'tree' };
  const peers = options.peers || [{ id: 'broken', raw_file_document_id: 'doc-broken' }, { id: 'valid', raw_file_document_id: 'doc-valid' }];
  const queries = [], statuses = [], published = [];
  const cached = new Map();
  const readCache = async file => { if (!cached.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' }); return cached.get(file); };
  let changed = false, builds = 0;
  const db = { async query(sql, values) {
    queries.push(sql);
    if (sql.includes('select d.*') && sql.includes('where d.id=$1')) return { rows: [main] };
    if (sql.includes('select storage_path')) return { rows: [{ storage_path: path.join(dir, values[0] + '.txt') }] };
    if (sql.includes('where d.id=any')) return { rows: values[0].map(id => {
      const p = id === main.id ? main : peers.find(p => p.id === id);
      return { id, raw_file_document_id: changed && id === main.id ? 'replaced' : p.raw_file_document_id };
    }) };
    if (sql.includes('where d.id<>$1')) return { rows: peers };
    if (sql.startsWith('insert into dna_matches')) { published.push(values); return { rows: [] }; }
    if (sql.startsWith('update dna_profiles set match_status')) statuses.push(values);
    return { rows: [] };
  } };
  const task = async data => {
    if (data.task === 'build') {
      builds++;
      if (data.rawFileDocumentId === 'doc-broken') throw new Error('RAR_UNSUPPORTED');

      const report = { version: 2, rawFileDocumentId: data.rawFileDocumentId, genomeBuild: '37', snpCount: 700 };
      cached.set(data.outPath, report); return report;
    }
    if (options.replaceDuringCompute) changed = true;
    return { segmentCount: 1, totalCm: 7, largestSegmentCm: 7, coverage: 0.5 };
  };
  const queue = createDnaQueue({ database: () => db, transaction: fn => fn(db), task, readCache, activeConsent: async () => options.consent !== false });
  return { queue, db, main, dir, queries, statuses, published, builds: () => builds };
}
test('one broken peer does not interrupt valid pairs or invalidate unrelated matches', async t => {
  const s = await setup(t); await s.queue.processProfile('main');
  assert.equal(s.published.length, 2);
  assert.deepEqual(s.statuses.at(-1), ['DONE:1;SKIPPED:1', 'main']);
  assert.equal(s.queries.some(sql => /algorithm_version=null/.test(sql)), false);
});
test('revoked consent stops processing before reading any source', async t => {
  const s = await setup(t, { consent: false }); await s.queue.processProfile('main');
  assert.equal(s.builds(), 0); assert.equal(s.published.length, 0); assert.deepEqual(s.statuses.at(-1), ['NOT_SHARED', 'main']);
});
test('input replaced during computation cannot publish either mirrored result', async t => {
  const s = await setup(t, { peers: [{ id: 'valid', raw_file_document_id: 'doc-valid' }], replaceDuringCompute: true });
  await s.queue.processProfile('main'); assert.equal(s.published.length, 0); assert.deepEqual(s.statuses.at(-1), ['DONE:0', 'main']);
});
test('unsupported input creates reusable negative metadata, never a genotype buffer', async t => {
  const kms = await startDnaTestKms(); t.after(() => kms.close());
  const s = await setup(t, { peers: [] });
  const input = path.join(s.dir, 'doc-main.txt');
  await writeEncryptedFile(input, Buffer.from('# build38\nrs1,1,100,AA'), { documentId: s.main.raw_file_document_id, ownerId: 'owner', kind: 'raw' });
  let builds = 0;
  const queue = createDnaQueue({ database: () => s.db, transaction: fn => fn(s.db), task: async data => {
    builds++; return buildProtectedGenotypeStore(data.rawPath, data.outPath, data.context);
  } });
  await assert.rejects(queue.ensureGenotypeStore(s.main), /UNSUPPORTED_BUILD/);
  await assert.rejects(queue.ensureGenotypeStore(s.main), /UNSUPPORTED_BUILD/);
  assert.equal(builds, 1);
  const output = path.join(s.dir, 'geno-protected-v1-g2-main-doc-main.enc');
  const cache = await readProtectedGenotypeStore(output, { documentId: 'doc-main', ownerId: 'owner', kind: 'genotypes' });
  assert.equal(cache.buffer.length, 0);
  assert.equal(cache.metadata.errorCode, 'UNSUPPORTED_BUILD');
  assert.doesNotMatch(JSON.stringify(cache.metadata), /sampleY|genotype/); cache.clear();
  await assert.rejects(fs.access(output + '.json'));
});
