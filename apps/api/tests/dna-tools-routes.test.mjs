import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createDnaToolsRouter } from '../src/dnaTools.js';

const TREE = '10000000-0000-4000-8000-000000000001', A = '20000000-0000-4000-8000-000000000001', B = '20000000-0000-4000-8000-000000000002';
const own = id => ({ id, raw_file_document_id: id, storage_path: '/synthetic/' + id, sharing: true, rights_active: true, storage_active: true });
async function api(t, { profiles = [own(A), own(B)], owner = true, run, lineage = true, disclosed = false } = {}) {
  let calls = 0;
  const database = () => ({ async query(sql, values) {
    if (sql.startsWith('select id from dna_profiles')) return { rows: [{ id: A }] };
    if (sql.startsWith('select id from trees')) return { rows: owner ? [{ id: TREE }] : [] };
    if (sql.includes('doc.storage_path')) return { rows: typeof profiles === 'function' ? profiles(++calls) : profiles };
    if (sql.includes('select d.id,') && sql.includes('where d.id=$1 and d.tree_id=$2')) return { rows: [{ id: A, sharing: true }] };
    if (sql.startsWith('insert into dna_lineage_consents') || sql.startsWith('update dna_lineage_consents')) return { rows: [], rowCount: 1 };
    if (sql.includes('where d.tree_id=$1 and d.created_by=$2')) return { rows: [{ id: A, haplogroup: 'H1a', sharing: lineage, lineage_consent: lineage, disclosure: disclosed, testing_company: 'Lab' }] };
    if (sql.includes('upper(trim')) {
      assert.match(sql, /d.share_for_matching is true/); assert.match(sql, /dna_consents/); assert.match(sql, /dna_lineage_consents/);
      return { rows: [{ haplogroup: 'H1a', disclosure: disclosed, person_id: A, living_status: 'living', given_name: 'PrivateGivenName', surname: 'Test', tree_name: 'SecretTree', owner_name: 'SecretOwner' }] };
    }
    throw new Error('Unexpected query');
  } });
  const app = express(); app.use(express.json()); app.use((req, res, next) => { req.user = { id: 'owner' }; next(); });
  app.use(createDnaToolsRouter({ database, run: run || (async () => ({ totalCm: 7, segments: [], quality: [] })) }));
  app.use((err, req, res, next) => res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { base: 'http://127.0.0.1:' + server.address().port, body: { profileA: A, profileB: B } };
}
async function compare(a, body = a.body) { return fetch(a.base + '/trees/' + TREE + '/dna/compare', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
test('owner pair produces output without disclosing filesystem paths', async t => {
  const a = await api(t); const r = await compare(a);
  assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.doesNotMatch(JSON.stringify(await r.json()), /synthetic/);
});
test('compare returns relation keys: same person in both kits is flagged, DNA group comes from cM and coverage', async t => {
  const P = '30000000-0000-4000-8000-000000000001';
  const a = await api(t, { profiles: [{ ...own(A), person_id: P }, { ...own(B), person_id: P }], run: async () => ({ totalCm: 3535.31, coverage: 0.99, segments: [], quality: [] }) });
  const body = await (await compare(a)).json();
  assert.equal(body.samePerson, true);
  assert.equal(body.treeRelationKey, null, 'у одного человека нет родства с самим собой');
  assert.equal(body.dnaRelationKey, 'dna-rel-parent-child');
});
test('compare without linked persons: no tree relation and not the same person; missing coverage tolerated', async t => {
  const a = await api(t, { run: async () => ({ totalCm: 700, segments: [], quality: [] }) });
  const body = await (await compare(a)).json();
  assert.equal(body.samePerson, false);
  assert.equal(body.treeRelationKey, null);
  assert.equal(body.dnaRelationKey, 'dna-rel-first-cousin');
});
test('foreign tree or foreign profile is rejected before computation', async t => {
  const a = await api(t, { owner: false, run: () => { throw Error('must not run'); } }); assert.equal((await compare(a)).status, 404);
  const b = await api(t, { profiles: [own(A)], run: () => { throw Error('must not run'); } }); assert.equal((await compare(b)).status, 404);
});
test('same ID, bad UUID and extra fields are rejected', async t => {
  const a = await api(t);
  for (const body of [{ profileA: A, profileB: A }, { profileA: 'bad', profileB: B }, { ...a.body, bypass: true }]) assert.equal((await compare(a, body)).status, 400);
});
test('all required consents are enforced before accessing source files', async t => {
  for (const key of ['sharing', 'rights_active', 'storage_active']) {
    const a = await api(t, { profiles: [{ ...own(A), [key]: false }, own(B)], run: () => { throw Error('must not run'); } });
    assert.equal((await compare(a)).status, 409);
  }
});
test('consent withdrawal or file replacement during calculation suppresses output', async t => {
  for (const change of [{ sharing: false }, { raw_file_document_id: 'replacement' }]) {
    const a = await api(t, { profiles: n => n === 1 ? [own(A), own(B)] : [{ ...own(A), ...change }, own(B)] });
    const r = await compare(a); assert.equal(r.status, 409); assert.equal((await r.json()).error, 'DNA_INPUT_CHANGED');
  }
});
test('lineage matches mask living people and require bilateral disclosure', async t => {
  const a = await api(t); const r = await fetch(a.base + '/trees/' + TREE + '/dna/lineages/mt');
  const data = await r.json(); assert.equal(r.status, 200); assert.equal(data.matches.length, 1);
  assert.equal(data.matches[0].treeName, null); assert.equal(data.matches[0].ownerName, null);
  assert.doesNotMatch(data.matches[0].person, /PrivateGivenName/); assert.equal(data.matches[0].evidence, 'SAME_REPORTED_HAPLOGROUP');
});
test('bilateral disclosure permits tree labels but not a living given name', async t => {
  const a = await api(t, { disclosed: true }); const r = await fetch(a.base + '/trees/' + TREE + '/dna/lineages/y');
  const data = await r.json(); assert.equal(data.matches[0].treeName, 'SecretTree'); assert.doesNotMatch(data.matches[0].person, /PrivateGivenName/);
});
test('lineage kind is whitelisted; invalid tree UUID is rejected', async t => {
  const a = await api(t);
  assert.equal((await fetch(a.base + '/trees/' + TREE + '/dna/lineages/other')).status, 400);
  assert.equal((await fetch(a.base + '/trees/bad/dna/lineages/mt')).status, 400);
});
