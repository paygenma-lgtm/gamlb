// Real Express handlers with a strictly synthetic transactional SQL fixture.
// No PostgreSQL connection, SMTP request, migration or real user data.
import { test, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import pg from 'pg';
import nodemailer from 'nodemailer';

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'gamlb-audit-fixture-'));
process.env.UPLOAD_DIR = uploads;
process.env.DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:1/synthetic_unused';
process.env.SMTP_HOST = 'smtp.example.invalid';
process.env.SMTP_USER = 'synthetic';
process.env.SMTP_PASS = 'synthetic';
const owner = 'a1111111-1111-4111-8111-111111111111';
const other = 'a2222222-2222-4222-8222-222222222222';
const tid = 'b1111111-1111-4111-8111-111111111111';
const keep = 'c1111111-1111-4111-8111-111111111111';
const remove = 'c2222222-2222-4222-8222-222222222222';
const rid = 'd1111111-1111-4111-8111-111111111111';
let state, trace, notifications, fail, sequence;
const result = rows => ({ rows: structuredClone(rows), rowCount: rows.length });

function query(s, sql, args, transaction) {
  const q = sql.replace(/\s+/g, ' ').trim();
  trace.push({ sql: q, transaction });
  if (fail && q.includes(fail)) throw new Error('SYNTHETIC_AUDIT_FAILURE');
  if (q.startsWith('select * from trees')) return result(s.tree && s.tree.id === args[0] && s.tree.owner_id === args[1] ? [s.tree] : []);
  if (q.startsWith('delete from trees')) {
    if (!s.tree || s.tree.id !== args[0] || s.tree.owner_id !== args[1]) return result([]);
    const old = s.tree; s.tree = null; s.changes = []; s.activity = []; return result([old]);
  }
  if (q.startsWith('insert into audit_log') && q.includes('from change_log')) {
    assert.match(q, /from change_log where tree_id=\$1$/);
    for (const property of ["'sourceLog', 'change_log'", "'sourceId', id", "'sourceCreatedAt', created_at", "'originalAction', action", "'before', before_state", "'after', after_state"]) assert.ok(q.includes(property), property);
    const rows = s.changes.filter(r => r.tree_id === args[0]);
    for (const r of rows) s.audit.push({ action: 'TREE_CHANGE_ARCHIVED', actorId: r.actor_id, treeId: r.tree_id,
      targetId: r.entity_id, details: { sourceLog: 'change_log', sourceId: r.id, sourceCreatedAt: r.created_at,
        operationId: args[1], originalAction: r.action, before: r.before_state, after: r.after_state } });
    return result(rows);
  }
  if (q.startsWith('insert into audit_log') && q.includes('from activity_log')) {
    assert.match(q, /from activity_log where tree_id=\$1$/);
    for (const property of ["'sourceLog', 'activity_log'", "'sourceId', id", "'sourceCreatedAt', created_at", "'originalAction', action", "'summary', summary"]) assert.ok(q.includes(property), property);
    const rows = s.activity.filter(r => r.tree_id === args[0]);
    for (const r of rows) s.audit.push({ action: 'TREE_ACTIVITY_ARCHIVED', actorId: r.user_id, treeId: r.tree_id,
      targetId: r.entity_id, details: { sourceLog: 'activity_log', sourceId: r.id, sourceCreatedAt: r.created_at,
        operationId: args[1], originalAction: r.action, summary: r.summary } });
    return result(rows);
  }
  if (q.startsWith('insert into audit_log')) {
    const row = { id: `audit-${sequence++}`, actorId: args[0], action: args[1], targetType: args[2],
      targetId: args[3], treeId: args[4], details: JSON.parse(args[5]) };
    s.audit.push(row); return result([row]);
  }
  if (q.startsWith('insert into activity_log')) { s.activity.push({ action: args[2] }); return result([]); }
  if (q.startsWith('select id,email,name from users')) return result([{ id: other, email: 'fixture@example.invalid', name: 'Synthetic fixture' }]);
  if (q.startsWith('insert into tree_access')) {
    if (s.access.some(r => r.tree_id === args[0] && r.user_id === args[1])) return result([]);
    const r = { id: 'access-fixture', tree_id: args[0], user_id: args[1], granted_by: args[2] };
    s.access.push(r); return result([r]);
  }
  if (q.startsWith('delete from tree_access')) {
    const found = s.access.filter(r => r.tree_id === args[0] && r.user_id === args[1]);
    s.access = s.access.filter(r => !found.includes(r)); return result(found);
  }
  if (q.startsWith('insert into messages')) { notifications.push({ type: 'inbox', transaction }); return result([]); }
  if (q.startsWith('select * from relationships')) {
    const found = s.relationships.filter(r => r.tree_id === args[1] && r.id === args[0] && !r.deleted_at);
    return result(found);
  }
  if (q.startsWith('update relationships set marriage_date')) {
    const r = s.relationships.find(r => r.id === args[6] && r.tree_id === args[7] && !r.deleted_at);
    if (!r) return result([]);
    if (args[0]) r.marriage_date = args[1] || null;
    if (args[2]) r.marriage_place = args[3] || null;
    if (args[4]) r.status = args[5];
    return result([r]);
  }
  if (q.startsWith('select fm1.family_id')) return result([{ family_id: 'family-fixture' }]);
  if (q.startsWith('select id from events where family_id')) return result([{ id: 'marriage-event-fixture' }]);
  if (q.startsWith('select') && q.includes('from events') && q.includes('family_id')) return result(s.marriage ? [s.marriage] : []);
  if (q.startsWith('update events set date_original')) {
    s.marriage.date_original = args[0]; s.marriage.description = args[1]; return result([s.marriage]);
  }
  if (q.startsWith('select count(*)::int as n from persons')) return result([{ n: args[1].filter(id => s.persons.some(p => p.id === id && p.tree_id === args[0])).length }]);
  if (q.startsWith('select') && q.includes('from persons') && q.includes('any(')) return result(s.persons.filter(p => p.tree_id === args[0] && args[1].includes(p.id)));
  if (q.startsWith('select p.sex')) return result(s.persons.filter(p => p.id === args[0]).map(p => ({ ...p, given_name: 'Synthetic', surname: 'Fixture' })));
  if (q.startsWith('select event_type')) return result([]);
  if (q.startsWith('select') && q.includes('from relationships')) return result(s.relationships.filter(r => r.tree_id === args[0]));
  if (q.startsWith('select') && q.includes('from documents')) return result(s.documents.filter(r => r.person_id === args[1]));
  if (q.startsWith('select') && q.includes('from dna_profiles')) return result(s.dna.filter(r => r.person_id === args[1]));
  if (q.startsWith('select') && q.includes('from events')) return result(s.events.filter(r => r.person_id === args[1]));
  if (q.startsWith('select') && q.includes('from family_members')) return result(s.members.filter(r => r.person_id === args[0]));
  if (q.startsWith('update relationships set from_person_id') || q.startsWith('update relationships set to_person_id')) {
    const key = q.includes('set from_person_id') ? 'from_person_id' : 'to_person_id';
    const found = s.relationships.filter(r => r[key] === args[1] && r.tree_id === args[2] && !r.deleted_at);
    for (const r of found) r[key] = args[0]; return result(found);
  }
  for (const [table, key] of [['documents','documents'], ['dna_profiles','dna'], ['events e','events']]) {
    if (q.startsWith(`update ${table} set person_id`)) {
      const found = s[key].filter(r => r.person_id === args[1] && r.tree_id === args[2]
        && (key !== 'events' || !s.events.some(x => x.person_id === args[0] && x.event_type === r.event_type)));
      for (const r of found) r.person_id = args[0]; return result(found);
    }
  }
  if (q.startsWith('update persons set deleted_at')) {
    const p = s.persons.find(p => p.id === args[0] && p.tree_id === args[1] && !p.deleted_at);
    if (!p) return result([]); p.deleted_at = '2026-10-13T12:00:00Z'; return result([p]);
  }
  if (q.startsWith('delete from family_members')) {
    const found = s.members.filter(r => r.person_id === args[0]); s.members = s.members.filter(r => !found.includes(r)); return result(found);
  }
  if (q.startsWith('update trees set root_person_id')) {
    if (s.tree.root_person_id !== args[2]) return result([]); s.tree.root_person_id = args[0]; return result([s.tree]);
  }
  if (q.startsWith('update relationships set deleted_at')) {
    const found = s.relationships.filter(r => r.from_person_id === r.to_person_id && r.tree_id === args[0] && !r.deleted_at);
    for (const r of found) r.deleted_at = '2026-10-13T12:00:00Z'; return result(found);
  }
  throw new Error(`Unexpected fixture SQL: ${q}`);
}
mock.method(pg.Pool.prototype, 'query', async (sql, args = []) => query(state, sql, args, false));
mock.method(pg.Pool.prototype, 'connect', async () => {
  let local;
  return { release() {}, async query(sql, args = []) {
    if (sql === 'begin') { local = structuredClone(state); trace.push({ sql, transaction: true }); return result([]); }
    if (sql === 'commit') { state = local; trace.push({ sql, transaction: true }); return result([]); }
    if (sql === 'rollback') { trace.push({ sql, transaction: true }); return result([]); }
    return query(local, sql, args, true);
  } };
});
mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { notifications.push({ type: 'email', transaction: false }); } }));
const { default: genealogy } = await import('../src/genealogy.js');
const { default: tools } = await import('../src/treeTools.js');
after(() => { mock.restoreAll(); fs.rmSync(uploads, { recursive: true }); });
beforeEach(() => {
  sequence = 0; fail = null; trace = []; notifications = [];
  state = { tree: { id: tid, owner_id: owner, name: 'Synthetic fixture', root_person_id: remove },
    changes: [1,2].map(i => ({ id: `change-${i}`, tree_id: tid, actor_id: owner, entity_id: keep, entity_type: 'person',
      action: 'update', created_at: '2026-10-12T12:00:00Z', before_state: { givenName: 'Synthetic before' }, after_state: { givenName: 'Synthetic after' } })),
    activity: [1,2,3].map(i => ({ id: `activity-${i}`, tree_id: tid, user_id: owner, entity_id: keep, entity_type: 'person',
      action: 'update', created_at: '2026-10-12T12:00:00Z', summary: 'Synthetic fixture' })),
    audit: [], access: [],
    relationships: [{ id: rid, tree_id: tid, from_person_id: keep, to_person_id: remove, relation_type: 'spouse',
      marriage_date: '2000', marriage_place: 'Synthetic place', status: 'married', deleted_at: null }],
    marriage: { id: 'marriage-event-fixture', family_id: 'family-fixture', date_original: '2000', description: 'Synthetic place' },
    persons: [keep,remove].map(id => ({ id, tree_id: tid, deleted_at: null, sex: null, living_status: 'unknown', privacy_status: 'private' })),
    documents: [{ id: 'document-fixture', tree_id: tid, person_id: remove }],
    dna: [{ id: 'dna-fixture', tree_id: tid, person_id: remove }],
    events: [{ id: 'event-fixture', tree_id: tid, person_id: remove, event_type: 'birth' }],
    members: [{ family_id: 'family-fixture', person_id: remove, role: 'partner' }] };
});

async function request(t, method, route, body, actor = owner) {
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: actor, name: 'Synthetic fixture' }; next(); });
  app.use('/api', genealogy, tools);
  app.use((e, _req, res, _next) => res.status(e.status || 500).json({ error: e.message }));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return fetch(`http://127.0.0.1:${server.address().port}/api${route}`, { method,
    headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const treePath = `/trees/${tid}`;
function assertAtomic() {
  const writes = trace.filter(q => /^(insert|update|delete)/i.test(q.sql) && !q.sql.startsWith('insert into messages') && !q.sql.startsWith('insert into activity_log'));
  assert.ok(writes.length); assert.ok(writes.every(q => q.transaction), 'all domain/audit writes use the transaction client');
}

test('deleting a tree preserves 2 change + 3 activity records and one independent deletion event', async t => {
  assert.equal((await request(t, 'DELETE', treePath)).status, 204);
  assert.equal(state.tree, null); assert.equal(state.audit.length, 6);
  assert.equal(state.audit.filter(r => r.action === 'TREE_CHANGE_ARCHIVED').length, 2);
  assert.equal(state.audit.filter(r => r.action === 'TREE_ACTIVITY_ARCHIVED').length, 3);
  assert.equal(state.audit.at(-1).action, 'TREE_DELETED'); assertAtomic();
});
test('a failure archiving history rolls back the tree deletion and partial archive', async t => {
  fail = 'from activity_log';
  assert.equal((await request(t, 'DELETE', treePath)).status, 500);
  assert.ok(state.tree); assert.equal(state.changes.length, 2); assert.equal(state.audit.length, 0);
});
test('a failure of the deletion event also rolls back archived history and deletion', async t => {
  fail = 'values ($1, $2, $3, $4, $5, $6::jsonb)';
  assert.equal((await request(t, 'DELETE', treePath)).status, 500);
  assert.ok(state.tree); assert.equal(state.audit.length, 0);
});
test('missing or foreign tree cannot be archived or deleted', async t => {
  assert.equal((await request(t, 'DELETE', treePath, undefined, other)).status, 404);
  assert.ok(state.tree); assert.equal(state.audit.length, 0);
});
test('relationship update records real before/after and rejects unlogged success on audit failure', async t => {
  const old = structuredClone(state.relationships[0]);
  fail = 'insert into audit_log';
  assert.equal((await request(t, 'PATCH', treePath + `/relationships/${rid}`, { marriageDate: '', status: null })).status, 500);
  assert.deepEqual(state.relationships[0], old); assert.equal(state.marriage.date_original, '2000');
});
test('a successful relationship update audits cleared fields with its derived marriage event', async t => {
  assert.equal((await request(t, 'PATCH', treePath + `/relationships/${rid}`, { marriageDate: '', status: null })).status, 200);
  assert.equal(state.audit.length, 1); assert.equal(state.audit[0].action, 'RELATIONSHIP_UPDATED');
  assert.equal(state.relationships[0].marriage_date, null); assert.equal(state.marriage.date_original, null); assertAtomic();
});
test('grant/revoke are audited once each; repeats do not log or notify', async t => {
  for (let i=0;i<2;i++) assert.equal((await request(t, 'POST', treePath + '/access', { email: 'fixture@example.invalid' })).status, 201);
  assert.equal(state.audit.length, 1); assert.equal(state.audit[0].action, 'TREE_ACCESS_GRANTED');
  assert.equal(notifications.filter(n => n.type === 'inbox').length, 1);
  assert.ok(notifications.every(n => !n.transaction));
  for (let i=0;i<2;i++) assert.equal((await request(t, 'DELETE', treePath + `/access/${other}`)).status, 204);
  assert.equal(state.audit.length, 2); assert.equal(state.audit[1].action, 'TREE_ACCESS_REVOKED'); assertAtomic();
});
test('failed grant audit rolls back access and sends no notification', async t => {
  fail = 'insert into audit_log';
  assert.equal((await request(t, 'POST', treePath + '/access', { email: 'fixture@example.invalid' })).status, 500);
  assert.equal(state.access.length, 0); assert.equal(notifications.length, 0);
});
test('merge audits actual transfers and does not change the existing merge algorithm', async t => {
  assert.equal((await request(t, 'POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove })).status, 200);
  assert.equal(state.audit.length, 1); assert.equal(state.audit[0].action, 'PERSON_MERGED');
  assert.equal(state.documents[0].person_id, keep); assert.equal(state.dna[0].person_id, keep);
  assert.equal(state.tree.root_person_id, keep); assert.ok(state.relationships[0].deleted_at); assertAtomic();
});
test('failed merge audit rolls back all transfers, deletion and root change', async t => {
  const before = structuredClone(state); fail = 'insert into audit_log';
  assert.equal((await request(t, 'POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove })).status, 500);
  assert.deepEqual(state, before);
});

test('empty history creates one deletion event; repeating deletion cannot archive twice', async t => {
  state.changes = []; state.activity = [];
  assert.equal((await request(t, 'DELETE', treePath)).status, 204);
  assert.equal(state.audit.length, 1);
  assert.deepEqual(state.audit[0].details.archived, { changeLog: 0, activityLog: 0 });
  assert.equal((await request(t, 'DELETE', treePath)).status, 404);
  assert.equal(state.audit.length, 1);
});
test('archives retain original source, timestamp, actor and snapshots with one operation ID', async t => {
  const source = structuredClone(state.changes[0]);
  assert.equal((await request(t, 'DELETE', treePath)).status, 204);
  const archived = state.audit[0];
  assert.equal(archived.actorId, source.actor_id);
  assert.equal(archived.details.sourceLog, 'change_log');
  assert.equal(archived.details.sourceId, source.id);
  assert.equal(archived.details.sourceCreatedAt, source.created_at);
  assert.deepEqual(archived.details.before, source.before_state);
  assert.deepEqual(archived.details.after, source.after_state);
  assert.equal(new Set(state.audit.map(r => r.details.operationId)).size, 1);
});
test('a relationship request with unchanged metadata/event produces no audit event', async t => {
  assert.equal((await request(t, 'PATCH', treePath + `/relationships/${rid}`, { marriageDate: '2000' })).status, 200);
  assert.equal(state.audit.length, 0);
});
test('failure of revoke audit preserves the existing grant', async t => {
  state.access.push({ id: 'existing-access', tree_id: tid, user_id: other, granted_by: owner });
  fail = 'insert into audit_log';
  assert.equal((await request(t, 'DELETE', treePath + `/access/${other}`)).status, 500);
  assert.equal(state.access.length, 1); assert.equal(state.audit.length, 0);
});
test('foreign owner is rejected on relationship, access and merge paths', async t => {
  const before = structuredClone(state);
  for (const [method, route, body] of [
    ['PATCH', treePath + `/relationships/${rid}`, { marriageDate: '' }],
    ['POST', treePath + '/access', { email: 'fixture@example.invalid' }],
    ['DELETE', treePath + `/access/${other}`, undefined],
    ['POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove }]
  ]) assert.equal((await request(t, method, route, body, other)).status, 404);
  assert.deepEqual(state, before); assert.equal(notifications.length, 0);
});
test('merge rejects a person outside this tree without recording or changing data', async t => {
  state.persons[1].tree_id = 'foreign-tree'; const before = structuredClone(state);
  assert.equal((await request(t, 'POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove })).status, 404);
  assert.deepEqual(state, before);
});
test('merge history identifies actual transferred records and removed self-link', async t => {
  assert.equal((await request(t, 'POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove })).status, 200);
  const details = state.audit[0].details;
  assert.equal(details.keepId, keep); assert.equal(details.removeId, remove);
  assert.equal(details.before.rootPersonId, remove); assert.equal(details.after.rootPersonId, keep);
  assert.deepEqual(details.after.documents.map(r => r.id), ['document-fixture']);
  assert.deepEqual(details.after.dnaProfiles.map(r => r.id), ['dna-fixture']);
  assert.deepEqual(details.after.events.map(r => r.id), ['event-fixture']);
  assert.deepEqual(details.after.relationships.map(r => r.id), [rid]);
  assert.ok(details.after.relationships[0].deleted_at);
  assert.equal(details.after.removedFamilyMembers.length, 1);
});
test('repeating a merge without remaining changes creates no second strict audit event', async t => {
  for (let i=0;i<2;i++) assert.equal((await request(t, 'POST', treePath + '/duplicates/merge', { keepId: keep, removeId: remove })).status, 200);
  assert.equal(state.audit.length, 1);
});
