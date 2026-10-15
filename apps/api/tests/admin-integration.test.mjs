// Integration of the three admin branches with synthetic users only.
// Pool.query/connect are intercepted before any handler runs: no database
// connection, migration, email, or real user data is involved.
import { test, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import pg from 'pg';

process.env.JWT_SECRET = 'synthetic-admin-integration-secret-0123456789';
process.env.TOTP_ENCRYPTION_KEY = 'synthetic-admin-integration-key-0123456789';
process.env.DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:1/synthetic_unused';
delete process.env.ADMIN_REQUIRE_2FA;
delete process.env.ADMIN_EMAIL;

const { createAdminMfa } = await import('../src/adminMfa.js');
const { default: adminRouter, requireAdmin } = await import('../src/admin.js');
const store = await import('../src/store.js');
const auth = await import('../src/auth.js');
const totp = await import('../src/totp.js');
const { csrfProtection, createCsrfToken } = await import('../src/csrf.js');
const source = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const cookieName = 'fixture_session';
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const adminId = 'a1111111-1111-4111-8111-111111111111';
const targetId = 'a2222222-2222-4222-8222-222222222222';
let users, audits, queries, backupGate, beforeBackupCas;

// Execute the actual server middleware/helper bodies without starting its
// background jobs or opening a database connection.
const requireUserSource = source.slice(source.indexOf('async function requireUser('), source.indexOf("app.get('/api/health'"));
const requireUser = new Function('cookieName', 'verifySession', 'findUserById', 'isSessionCurrent',
  `${requireUserSource}; return requireUser;`)(cookieName, auth.verifySession, store.findUserById, auth.isSessionCurrent);
const sessionSource = source.slice(source.indexOf('function setSession('), source.indexOf('async function issueEmailVerification('));
function sessions(mfa) {
  return new Function('cookieName', 'isProduction', 'issueSession', 'clearMfaCookie',
    `${sessionSource}; return { setSession, clearSession };`)(cookieName, true, auth.issueSession, mfa.clearMfaCookie);
}

function rows(value) { return { rows: value }; }
mock.method(pg.Pool.prototype, 'connect', () => { throw new Error('A real DB connection is forbidden in this fixture'); });
mock.method(pg.Pool.prototype, 'query', async function (sql, params = []) {
  const q = sql.replace(/\s+/g, ' ').trim();
  queries.push({ sql: q, params });
  if (q.startsWith('select') && q.includes('from users')) {
    const values = q.includes('where id = $1') ? [users.get(params[0])].filter(Boolean) : [...users.values()];
    return rows(structuredClone(values));
  }
  if (q.startsWith('update users set session_version')) {
    const user = users.get(params[0]);
    if (!user) return rows([]);
    user.sessionVersion++;
    return rows([{ sessionVersion: user.sessionVersion }]);
  }
  if (q.startsWith('update users set totp_backup_hashes = $1::jsonb')) {
    assert.match(q, /session_version = \$3/);
    assert.match(q, /totp_secret_enc = \$4/);
    assert.match(q, /totp_enabled = true/);
    assert.match(q, /status is distinct from 'blocked'/);
    assert.match(q, /totp_backup_hashes = \$5::jsonb/);
    if (beforeBackupCas) beforeBackupCas();
    // Emulate one atomic statement, including its compare-and-swap predicates.
    const user = users.get(params[1]);
    if (!user || user.sessionVersion !== params[2] || user.totpSecretEnc !== params[3]
        || !user.totpEnabled || user.status === 'blocked'
        || JSON.stringify(user.totpBackupHashes) !== params[4]) return rows([]);
    user.totpBackupHashes = JSON.parse(params[0]);
    return rows([structuredClone(user)]);
  }
  if (q.startsWith('update users set')) {
    const user = users.get(params.at(-1));
    assert.ok(user, 'fixture user exists');
    if (q.includes('totp_backup_hashes') && backupGate) await backupGate();
    const fields = { status: 'status', role: 'role', totp_backup_hashes: 'totpBackupHashes',
      totp_secret_enc: 'totpSecretEnc', totp_enabled: 'totpEnabled' };
    for (const match of q.matchAll(/(\w+) = \$(\d+)/g)) {
      const key = fields[match[1]];
      if (key) user[key] = key === 'totpBackupHashes' ? JSON.parse(params[Number(match[2]) - 1]) : params[Number(match[2]) - 1];
    }
    return rows([structuredClone(user)]);
  }
  if (q.startsWith('insert into audit_log')) {
    const entry = { id: String(audits.length), actorId: params[0], action: params[1],
      targetType: params[2], targetId: params[3], details: JSON.parse(params[5]) };
    audits.push(entry);
    return rows([entry]);
  }
  if (q.includes('count(*)::int as n from audit_log')) return rows([{ n: audits.length }]);
  if (q.startsWith('select a.id')) return rows(structuredClone(audits));
  if (q.includes('count(*)::int as n from change_log')) return rows([{ n: 0 }]);
  if (q.startsWith('select c.id')) return rows([]);
  throw new Error(`Unexpected fixture query: ${q}`);
});
after(() => mock.restoreAll());
beforeEach(() => {
  queries = []; audits = []; backupGate = null; beforeBackupCas = null;
  users = new Map([adminId, targetId].map((id, i) => [id, {
    id, name: 'Synthetic fixture', email: `fixture${i}@example.invalid`, role: i ? 'user' : 'admin',
    status: 'active', sessionVersion: 0, totpEnabled: !i,
    totpSecretEnc: totp.encryptSecret(secret), totpBackupHashes: [totp.hashBackupCode('ABCDE-FGHIJ')]
  }]));
  delete process.env.ADMIN_REQUIRE_2FA;
});

async function fixture(t) {
  const mfa = createAdminMfa({ cookieName, isProduction: false });
  const app = express();
  app.use(express.json(), cookieParser());
  app.use(csrfProtection({ allowedOrigins: ['http://fixture.invalid'], secure: false }));
  app.use('/api/auth/totp', requireUser, mfa.router);
  app.use('/api/admin', requireUser, requireAdmin, mfa.requireAdminMfa, adminRouter);
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, { user = users.get(adminId), mfaToken, cookie, body, method = body ? 'POST' : 'GET', csrf = true } = {}) => {
    const token = createCsrfToken();
    const cookies = [`gamlb_csrf=${token}`];
    if (cookie) cookies.push(cookie);
    else if (user) cookies.push(`${cookieName}=${auth.issueSession(user)}`);
    if (mfaToken) cookies.push(`${cookieName}_mfa=${mfaToken}`);
    return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookies.join('; '),
      ...(csrf ? { 'X-CSRF-Token': token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  };
}

test('one backup code grants MFA to exactly one of two concurrent requests', async t => {
  const request = await fixture(t);
  // On the unfixed branch hold both writes until both requests consumed the
  // same old list. A correct conditional write does not use this path.
  let arrivals = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  backupGate = async () => { if (++arrivals === 2) release(); await gate; };
  const responses = await Promise.all([1, 2].map(() => request('/api/auth/totp/verify', { body: { code: 'ABCDE-FGHIJ' } })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 401]);
  assert.equal(responses.filter(r => (r.headers.get('set-cookie') || '').includes(`${cookieName}_mfa=`)).length, 1);
  assert.equal(audits.filter(a => a.action === 'ADMIN_2FA_BACKUP_USED').length, 1);
  assert.equal((await request('/api/auth/totp/verify', { body: { code: 'ABCDE-FGHIJ' } })).status, 401);
});

test('logout clears both cookies with compatible production attributes', () => {
  const mfa = createAdminMfa({ cookieName, isProduction: true });
  const cleared = [];
  sessions(mfa).clearSession({ clearCookie: (name, options) => cleared.push({ name, options }) });
  assert.deepEqual(cleared.map(x => x.name).sort(), [cookieName, `${cookieName}_mfa`].sort());
  for (const { options } of cleared) assert.deepEqual(options, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
});

test('new primary login clears previous MFA confirmation on the same browser', () => {
  const mfa = createAdminMfa({ cookieName, isProduction: true });
  const calls = [];
  sessions(mfa).setSession({ clearCookie: name => calls.push(['clear', name]), cookie: name => calls.push(['set', name]) }, users.get(adminId));
  assert.deepEqual(calls, [['clear', `${cookieName}_mfa`], ['set', cookieName]]);
});

test('public user excludes secrets and internal session version from both branches', () => {
  const safe = store.publicUser({ ...users.get(adminId), passwordHash: 'fixture', providerId: 'fixture', emailVerifyCodeHash: 'fixture', emailVerifyExpires: 'fixture' });
  for (const key of ['passwordHash', 'providerId', 'emailVerifyCodeHash', 'emailVerifyExpires', 'sessionVersion', 'totpSecretEnc', 'totpBackupHashes']) assert.ok(!(key in safe), key);
  assert.equal(safe.totpEnabled, true);
});

test('journal enforces primary login, admin role and enabled MFA', async t => {
  const request = await fixture(t);
  assert.equal((await request('/api/admin/changes', { user: null })).status, 401);
  assert.equal((await request('/api/admin/changes', { user: users.get(targetId) })).status, 403);
  assert.equal((await request('/api/admin/changes')).status, 403);
  const response = await request('/api/admin/changes', { mfaToken: totp.signMfaToken(users.get(adminId)) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { entries: [], total: 0, limit: 50, offset: 0 });
});

test('blocking preserves before/after audit and revokes both kinds of token', async t => {
  const request = await fixture(t);
  const target = structuredClone(users.get(targetId));
  const session = auth.verifySession(auth.issueSession(target));
  const mfa = totp.signMfaToken(target);
  const response = await request(`/api/admin/users/${targetId}`, { method: 'PATCH', body: { status: 'blocked' }, mfaToken: totp.signMfaToken(users.get(adminId)) });
  assert.equal(response.status, 200);
  assert.equal(users.get(targetId).sessionVersion, 1);
  assert.equal(auth.isSessionCurrent(session, users.get(targetId)), false);
  assert.equal(totp.isMfaTokenValid(mfa, users.get(targetId)), false);
  assert.deepEqual(audits.at(-1).details, { before: { status: 'active' }, after: { status: 'blocked' } });
});

test('admin forced logout revokes sessions and preserves journal entry', async t => {
  const request = await fixture(t);
  const target = structuredClone(users.get(targetId));
  const response = await request(`/api/admin/users/${targetId}/logout`, { body: {}, mfaToken: totp.signMfaToken(users.get(adminId)) });
  assert.equal(response.status, 200);
  assert.equal(auth.isSessionCurrent(auth.verifySession(auth.issueSession(target)), users.get(targetId)), false);
  assert.equal(totp.isMfaTokenValid(totp.signMfaToken(target), users.get(targetId)), false);
  assert.equal(audits.at(-1).action, 'SESSIONS_REVOKED');
});

test('new MFA routes retain CSRF enforcement', async t => {
  const request = await fixture(t);
  const response = await request('/api/auth/totp/verify', { csrf: false, body: { code: totp.totpCode(secret) } });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'CSRF_TOKEN_MISSING');
  assert.equal((await request('/api/auth/totp/verify', { body: { code: totp.totpCode(secret) } })).status, 200);
});

test('a concurrent revocation, block, setup rotation or disable prevents backup confirmation', async t => {
  const request = await fixture(t);
  for (const mutate of [
    user => user.sessionVersion++,
    user => { user.status = 'blocked'; },
    user => { user.totpSecretEnc = totp.encryptSecret(secret); },
    user => { user.totpEnabled = false; }
  ]) {
    const original = structuredClone(users.get(adminId));
    beforeBackupCas = () => mutate(users.get(adminId));
    const response = await request('/api/auth/totp/verify', { body: { code: 'ABCDE-FGHIJ' } });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.deepEqual(users.get(adminId).totpBackupHashes, original.totpBackupHashes);
    assert.equal(audits.length, 0);
    users.set(adminId, original);
  }
});

test('mandatory MFA requires enrollment; optional mode preserves un-enrolled admin access', async t => {
  const request = await fixture(t);
  users.get(adminId).totpEnabled = false;
  assert.equal((await request('/api/admin/changes')).status, 200);
  process.env.ADMIN_REQUIRE_2FA = 'true';
  const denied = await request('/api/admin/changes');
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, 'ADMIN_2FA_REQUIRED');
  assert.equal((await request('/api/auth/totp/status')).status, 200);
});

test('journal rejects invalid filters and clamps page size without accepting SQL input', async t => {
  const request = await fixture(t);
  const mfaToken = totp.signMfaToken(users.get(adminId));
  for (const suffix of ['?actorId=invalid', '?from=invalid', '?offset=-1', '?limit=1;select']) {
    assert.equal((await request(`/api/admin/changes${suffix}`, { mfaToken })).status, 400);
  }
  const response = await request('/api/admin/changes?limit=999&offset=25&to=2026-10-13', { mfaToken });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { entries: [], total: 0, limit: 200, offset: 25 });
  const query = queries.find(q => q.sql.startsWith('select c.id'));
  assert.match(query.sql, /created_at < \$1::timestamptz/);
  assert.match(query.sql, /order by c.created_at desc, c.id desc limit 200 offset 25/);
  assert.deepEqual(query.params, ['2026-10-14T00:00:00.000Z']);
});
