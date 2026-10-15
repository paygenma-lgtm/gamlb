// Проверка двухэтапного входа администратора на базе (план 2.3н, кабинет
// администратора, пункт 3). Криптографию кодов проверяет
// tests/totp.test.mjs; здесь — миграция 023, маршруты /api/auth/totp и замок
// на зону администратора.
//
// Скрипт создаёт своих пользователей и удаляет только их (и записи журнала от
// их имени).

import express from 'express';
import cookieParser from 'cookie-parser';
import { getDb } from '../src/db.js';
import adminRouter from '../src/admin.js';
import { createAdminMfa } from '../src/adminMfa.js';
import { findUserById } from '../src/store.js';
import { totpCode } from '../src/totp.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет записи и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const A1 = { id: 'd1d1d1d1-d1d1-d1d1-d1d1-d1d1d1d1d1d1', role: 'admin', email: 'mfa-admin1@example.com', name: 'Админ 1 (код)' };
const A2 = { id: 'd2d2d2d2-d2d2-d2d2-d2d2-d2d2d2d2d2d2', role: 'admin', email: 'mfa-admin2@example.com', name: 'Админ 2 (код)' };
const USER = { id: 'd3d3d3d3-d3d3-d3d3-d3d3-d3d3d3d3d3d3', role: 'user', email: 'mfa-user@example.com', name: 'Пользователь (код)' };
let current = A1.id;
let jar = {};

const mfa = createAdminMfa({ cookieName: 'test_session', isProduction: false });
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(async (req, _res, next) => { req.user = await findUserById(current); next(); });
app.use('/api/auth/totp', mfa.router);
app.use('/api/admin', mfa.requireAdminMfa, adminRouter);
app.use((err, _req, res, _next) => { res.status(err.status || 500).json({ error: err.message }); });

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

async function request(method, url, body) {
  const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  for (const line of res.headers.getSetCookie?.() || []) {
    const [pair] = line.split(';');
    const [name, ...rest] = pair.split('=');
    jar[name] = rest.join('=');
  }
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed, headers: res.headers };
}

const wrong = (secret) => (totpCode(secret) === '000000' ? '111111' : '000000');

async function run() {
  for (const u of [A1, A2, USER]) {
    await getDb().query(
      `insert into users(id, email, name, role, status)
       values ($1, $2, $3, $4, 'active') on conflict (id) do nothing`,
      [u.id, u.email, u.name, u.role]
    );
  }

  console.log('Без двухэтапного входа');
  let r = await request('GET', '/auth/totp/status');
  check('статус: не настроен', r.status === 200 && r.body.enrolled === false && r.body.verified === false, r.body);
  r = await request('GET', '/admin/settings');
  check('админка открыта (ADMIN_REQUIRE_2FA не задан)', r.status === 200, r.body);

  console.log('Только для администраторов');
  current = USER.id;
  r = await request('POST', '/auth/totp/setup');
  check('обычному пользователю настройка закрыта — 403', r.status === 403, r.body);
  current = A1.id;

  console.log('Настройка');
  r = await request('POST', '/auth/totp/enable', { code: '123456' });
  check('enable без setup — 400 SETUP_REQUIRED', r.status === 400 && r.body.error === 'SETUP_REQUIRED', r.body);
  r = await request('POST', '/auth/totp/setup');
  check('setup — 200 с секретом и адресом otpauth', r.status === 200 && /^[A-Z2-7]{32}$/.test(r.body.secret) && r.body.otpauthUri.startsWith('otpauth://totp/GAMLB:'), r.body);
  const secret = r.body.secret;
  const stored = (await getDb().query('select totp_secret_enc, totp_enabled from users where id=$1', [A1.id])).rows[0];
  check('в базе секрет зашифрован, а не открытый', stored.totp_secret_enc?.startsWith('v1:') && !stored.totp_secret_enc.includes(secret), stored.totp_secret_enc);
  check('до подтверждения вход не включён', stored.totp_enabled === false);
  r = await request('POST', '/auth/totp/enable', { code: wrong(secret) });
  check('неверный код — 400 INVALID_CODE', r.status === 400 && r.body.error === 'INVALID_CODE', r.body);
  check('после неверного кода вход не включён', (await findUserById(A1.id)).totpEnabled === false);
  r = await request('POST', '/auth/totp/enable', {});
  check('пустое тело — 400', r.status === 400, r.body);
  r = await request('POST', '/auth/totp/enable', { code: totpCode(secret) });
  check('верный код — 200 и 8 резервных кодов', r.status === 200 && r.body.backupCodes?.length === 8, r.body);
  const backup = r.body.backupCodes || [];
  const after = await findUserById(A1.id);
  check('вход включён', after.totpEnabled === true);
  check('резервные коды в базе — хеши, не сами коды', after.totpBackupHashes.length === 8 && !JSON.stringify(after.totpBackupHashes).includes(backup[0]), after.totpBackupHashes);
  check('после включения выдана кука «код введён»', Boolean(jar.test_session_mfa));
  r = await request('POST', '/auth/totp/setup');
  check('повторный setup при включённом входе — 409', r.status === 409, r.body);
  r = await request('GET', '/auth/totp/status');
  check('статус: настроен, код введён, 8 резервных', r.body.enrolled && r.body.verified && r.body.backupCodesLeft === 8, r.body);
  const audit = (await getDb().query("select details from audit_log where action = 'ADMIN_2FA_ENABLED' and actor_id = $1", [A1.id])).rows[0];
  check('включение записано в журнал, коды в журнал не попали', audit && !JSON.stringify(audit).includes(backup[0]), audit);

  console.log('Замок на зону администратора');
  r = await request('GET', '/admin/settings');
  check('с кукой «код введён» админка открыта', r.status === 200, r.body);
  jar = {};
  r = await request('GET', '/admin/settings');
  check('без куки — 403 ADMIN_2FA_CODE_REQUIRED', r.status === 403 && r.body.error === 'ADMIN_2FA_CODE_REQUIRED', r.body);
  r = await request('POST', '/auth/totp/verify', { code: wrong(secret) });
  check('неверный код — 401', r.status === 401 && r.body.error === 'INVALID_CODE', r.body);
  r = await request('GET', '/admin/settings');
  check('после неверного кода админка закрыта', r.status === 403, r.body);
  jar = { test_session_mfa: 'forged.cookie.value' };
  r = await request('GET', '/admin/settings');
  check('подделанная кука не пускает', r.status === 403, r.body);
  jar = {};
  r = await request('POST', '/auth/totp/verify', { code: totpCode(secret) });
  check('верный код — 200', r.status === 200 && r.body.ok === true, r.body);
  r = await request('GET', '/admin/settings');
  check('после верного кода админка открыта', r.status === 200, r.body);

  console.log('Кука другого администратора');
  const keep = { ...jar };
  current = A2.id;
  r = await request('GET', '/admin/settings');
  check('чужая кука «код введён» другому администратору не подходит, но у него вход не включён — пускает', r.status === 200, r.body);
  process.env.ADMIN_REQUIRE_2FA = 'true';
  r = await request('GET', '/admin/settings');
  check('ADMIN_REQUIRE_2FA=true: без включённого входа — 403 ADMIN_2FA_REQUIRED', r.status === 403 && r.body.error === 'ADMIN_2FA_REQUIRED', r.body);
  r = await request('GET', '/auth/totp/status');
  check('настройка при этом доступна, статус: required', r.status === 200 && r.body.required === true && r.body.enrolled === false, r.body);
  delete process.env.ADMIN_REQUIRE_2FA;
  current = A1.id;
  jar = keep;
  r = await request('GET', '/admin/settings');
  check('первый администратор по-прежнему допущен', r.status === 200, r.body);

  console.log('Резервные коды');
  jar = {};
  r = await request('POST', '/auth/totp/verify', { code: backup[0] });
  check('резервный код — 200, осталось 7', r.status === 200 && r.body.backupCodesLeft === 7, r.body);
  jar = {};
  r = await request('POST', '/auth/totp/verify', { code: backup[0] });
  check('тот же резервный код второй раз — 401', r.status === 401, r.body);
  jar = {};
  r = await request('POST', '/auth/totp/verify', { code: backup[1].replace('-', '').toLowerCase() });
  check('резервный код без дефиса и строчными — 200', r.status === 200 && r.body.backupCodesLeft === 6, r.body);
  const used = (await getDb().query("select count(*)::int as n from audit_log where action = 'ADMIN_2FA_BACKUP_USED' and actor_id = $1", [A1.id])).rows[0].n;
  check('использование резервных кодов записано в журнал (2)', used === 2, used);

  console.log('Публичный пользователь');
  const { publicUser } = await import('../src/store.js');
  const safe = publicUser(await findUserById(A1.id));
  check('publicUser не отдаёт секрет и хеши', !('totpSecretEnc' in safe) && !('totpBackupHashes' in safe) && safe.totpEnabled === true, Object.keys(safe));
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    const db = getDb();
    await db.query('delete from audit_log where actor_id = any($1::uuid[])', [[A1.id, A2.id, USER.id]]).catch((e) => console.log('  уборка журнала:', e.message));
    await db.query('delete from users where id = any($1::uuid[])', [[A1.id, A2.id, USER.id]]).catch((e) => console.log('  уборка пользователей:', e.message));
    server.close();
    await db.end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
