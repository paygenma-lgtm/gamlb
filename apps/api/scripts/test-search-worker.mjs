import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import express from 'express';
import { getDb } from '../src/db.js';
import { createOwnerDb } from '../tests/helpers/ownerDb.mjs';
import searchRouter from '../src/search.js';

const db = getDb();
// Индекс удаляется и создаётся заново: это права владельца схемы (OWNER_DATABASE_URL).
const ownerDb = createOwnerDb();
const { rows: [database] } = await db.query('select current_database() as name');
assert.match(database.name, /test/i, 'This test refuses to run outside a database with "test" in its name');

async function waitForName(personId, expected, worker) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (worker.exitCode !== null || worker.signalCode !== null) {
      throw new Error(`Search worker exited before indexing: ${worker.exitCode ?? worker.signalCode}`);
    }
    const { rows } = await db.query('select surname from search_index where person_id = $1', [personId]);
    if (rows[0]?.surname === expected) return;
    await sleep(100);
  }
  throw new Error(`Search index did not reach expected surname: ${expected}`);
}

function startWorker() {
  const worker = spawn(process.execPath, ['scripts/search-worker.js'], {
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  worker.output = '';
  for (const stream of [worker.stdout, worker.stderr]) {
    stream.on('data', chunk => { worker.output += chunk.toString(); });
  }
  return worker;
}

async function stopWorker(worker) {
  if (!worker || worker.exitCode !== null || worker.signalCode !== null) return;
  worker.kill('SIGTERM');
  await Promise.race([
    once(worker, 'exit'),
    sleep(5000, undefined, { ref: false }).then(() => { throw new Error('Search worker did not stop'); })
  ]);
}

let worker;
let server;
try {
  const { rows: [owner] } = await db.query(
    "insert into users(email, name) values ($1, 'Synthetic owner') returning id",
    [`${randomUUID()}@example.invalid`]
  );
  const { rows: [tree] } = await db.query(
    "insert into trees(owner_id, name) values ($1, 'Synthetic tree') returning id",
    [owner.id]
  );
  const { rows: [person] } = await db.query(
    'insert into persons(tree_id) values ($1) returning id', [tree.id]
  );
  await db.query(
    "insert into person_names(person_id, given_name, surname) values ($1, 'Synthetic', 'Before')",
    [person.id]
  );

  worker = startWorker();
  await waitForName(person.id, 'Before', worker);
  await stopWorker(worker);
  worker = null;

  await db.query("update person_names set surname = 'After' where person_id = $1", [person.id]);
  const { rows: beforeRestart } = await db.query(
    'select surname from search_index where person_id = $1', [person.id]
  );
  assert.equal(beforeRestart[0]?.surname, 'Before', 'The index must not refresh without a worker');

  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: owner.id, role: req.get('x-test-role') };
    next();
  });
  app.use('/api', searchRouter);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const refreshUrl = `http://127.0.0.1:${server.address().port}/api/search/refresh`;
  const forbidden = await fetch(refreshUrl, { method: 'POST', headers: { 'x-test-role': 'user' } });
  assert.equal(forbidden.status, 403);
  let completed = false;
  const adminRequest = fetch(refreshUrl, { method: 'POST', headers: { 'x-test-role': 'admin' } })
    .then(response => { completed = true; return response; });
  await sleep(500);
  assert.equal(completed, false, 'Admin refresh must wait for the worker');
  worker = startWorker();
  const adminResponse = await adminRequest;
  assert.equal(adminResponse.status, 200);
  assert.deepEqual(await adminResponse.json(), { ok: true });
  const { rows: afterAdmin } = await db.query(
    'select surname from search_index where person_id = $1', [person.id]
  );
  assert.equal(afterAdmin[0]?.surname, 'After', 'Admin success means the index has been refreshed');
  const secondWorker = startWorker();
  try {
    const client = await db.connect();
    try {
      await client.query('begin');
      await client.query("update person_names set surname = 'CommittedLate' where person_id = $1", [person.id]);
      await db.query("update trees set name = 'Concurrent update' where id = $1", [tree.id]);
      await sleep(500);
      await client.query('commit');
    } finally {
      client.release();
    }
    await waitForName(person.id, 'CommittedLate', worker);

    await ownerDb.query('drop index idx_search_index_person_id');
    try {
      await db.query("update person_names set surname = 'Retry' where person_id = $1", [person.id]);
      const deadline = Date.now() + 10000;
      while (!/search-worker.*(ошибк|error)/i.test(worker.output + secondWorker.output) && Date.now() < deadline) {
        await sleep(100);
      }
      assert.match(worker.output + secondWorker.output, /search-worker.*(ошибк|error)/i, 'Refresh failure must be reported');
    } finally {
      await ownerDb.query('create unique index idx_search_index_person_id on search_index (person_id)');
    }
    await waitForName(person.id, 'Retry', worker);
  } finally {
    await stopWorker(secondWorker);
  }

  await stopWorker(worker);
  worker = null;
  await db.query("update person_names set surname = 'AfterCrash' where person_id = $1", [person.id]);
  const blocker = await db.connect();
  try {
    await blocker.query('begin');
    await blocker.query('lock table persons in access exclusive mode');
    worker = startWorker();
    const deadline = Date.now() + 10000;
    let blocked = false;
    while (!blocked && Date.now() < deadline) {
      const { rows: [state] } = await db.query(
        "select exists(select 1 from pg_stat_activity where query = 'select refresh_search_index()' and wait_event_type = 'Lock') as blocked"
      );
      blocked = state.blocked;
      if (!blocked) await sleep(100);
    }
    assert.equal(blocked, true, 'Worker must be interrupted during a refresh');
    worker.kill('SIGKILL');
    await once(worker, 'exit');
    worker = null;
  } finally {
    await blocker.query('rollback');
    blocker.release();
  }
  worker = startWorker();
  await waitForName(person.id, 'AfterCrash', worker);
  console.log('Search worker indexes synthetic changes and recovers after restart');
} finally {
  await stopWorker(worker);
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await db.end();
  await ownerDb.end();
}
