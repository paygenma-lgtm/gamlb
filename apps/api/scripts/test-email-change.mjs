// Проверка смены адреса почты на базе (миграция 032): функции хранилища из store.js. Маршруты, порядок проверок
// и перевыдачу сессии проверяет tests/email-change.test.mjs (разбор текста); здесь — SQL, атомарность,
// предел попыток, срок, гонка занятого адреса и каскад удаления.
//
// Запуск: только на копии БД с "test" в имени и только по отдельному разрешению владельца (после применения
// миграции 032). Скрипт создаёт своих пользователей и удаляет только их.

import { getDb } from '../src/db.js';
import {
  findUserById, createEmailChangeRequest, consumeEmailChangeAttempt, closeEmailChangeRequest,
  confirmEmailChange, createPasswordReset
} from '../src/store.js';

const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();
if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест создаёт и удаляет записи и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const A = { id: 'e1e1e1e1-e1e1-e1e1-e1e1-e1e1e1e1e1e1', email: 'email-change-a@example.com', name: 'Смена почты A' };
const B = { id: 'e2e2e2e2-e2e2-e2e2-e2e2-e2e2e2e2e2e2', email: 'email-change-b@example.com', name: 'Смена почты B' };

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}
const q = (sql, params) => getDb().query(sql, params);

async function run() {
  for (const u of [A, B]) {
    await q(`insert into users(id, email, name, role, status, email_verified) values ($1,$2,$3,'user','active',true) on conflict (id) do nothing`, [u.id, u.email, u.name]);
  }

  console.log('Запрос смены');
  const first = await createEmailChangeRequest(A.id, 'email-change-new@example.com', 'hash-1');
  check('запрос создан, срок в будущем', first && new Date(first.expiresAt) > new Date(), first);
  const second = await createEmailChangeRequest(A.id, 'email-change-new2@example.com', 'hash-2');
  const active = await q('select count(*)::int as n from email_change_requests where user_id=$1 and used_at is null', [A.id]);
  check('активный запрос один (новый закрыл прежний)', active.rows[0].n === 1 && second.id !== first.id, active.rows[0]);

  console.log('Попытки ввода кода');
  for (let i = 1; i <= 5; i++) {
    const row = await consumeEmailChangeAttempt(A.id, 5);
    check(`попытка ${i} засчитана`, row && row.attempts === i, row);
  }
  check('шестая попытка отклонена (предел 5)', (await consumeEmailChangeAttempt(A.id, 5)) === null);
  await closeEmailChangeRequest(second.id);
  const closed = await q('select used_at from email_change_requests where id=$1', [second.id]);
  check('исчерпанный запрос закрыт', closed.rows[0].used_at !== null);

  console.log('Срок кода');
  const third = await createEmailChangeRequest(A.id, 'email-change-new3@example.com', 'hash-3');
  await q(`update email_change_requests set expires_at = now() - interval '1 second' where id=$1`, [third.id]);
  check('просроченный запрос не принимается', (await consumeEmailChangeAttempt(A.id, 5)) === null);

  console.log('Подтверждение');
  const fourth = await createEmailChangeRequest(A.id, 'Email-Change-Final@Example.com', 'hash-4');
  await createPasswordReset(A.id, 'reset-hash', new Date(Date.now() + 600000));
  const before = await findUserById(A.id);
  const updated = await confirmEmailChange({ requestId: fourth.id, userId: A.id, newEmail: 'Email-Change-Final@Example.com' });
  check('адрес сменён и приведён к нижнему регистру', updated && updated.email === 'email-change-final@example.com', updated?.email);
  check('адрес подтверждён', updated.emailVerified === true);
  check('версия сессий выросла на 1', updated.sessionVersion === before.sessionVersion + 1, [before.sessionVersion, updated.sessionVersion]);
  const resets = await q('select count(*)::int as n from password_resets where user_id=$1 and used_at is null', [A.id]);
  check('коды сброса пароля погашены', resets.rows[0].n === 0, resets.rows[0]);
  check('повторное подтверждение того же запроса — null', (await confirmEmailChange({ requestId: fourth.id, userId: A.id, newEmail: 'x@example.com' })) === null);

  console.log('Адрес занят между запросом и подтверждением');
  const fifth = await createEmailChangeRequest(A.id, B.email, 'hash-5');
  let taken = null;
  try { await confirmEmailChange({ requestId: fifth.id, userId: A.id, newEmail: B.email }); } catch (error) { taken = error; }
  check('занятый адрес — EMAIL_ALREADY_EXISTS', taken && taken.code === 'EMAIL_ALREADY_EXISTS', taken?.message);
  const still = await findUserById(A.id);
  check('адрес пользователя не изменился', still.email === 'email-change-final@example.com', still.email);
  const reopened = await q('select used_at from email_change_requests where id=$1', [fifth.id]);
  check('транзакция откатилась: запрос остался открытым (его закрывает маршрут)', reopened.rows[0].used_at === null);

  console.log('Каскад при удалении аккаунта');
  await q('delete from users where id=$1', [A.id]);
  const left = await q('select count(*)::int as n from email_change_requests where user_id=$1', [A.id]);
  check('строки запросов удалены вместе с пользователем', left.rows[0].n === 0, left.rows[0]);
}

run()
  .catch((error) => { failures++; console.log('  FAIL исключение — ' + (error.stack || error.message)); })
  .finally(async () => {
    await getDb().query('delete from users where id = any($1)', [[A.id, B.id]]).catch(() => {});
    await getDb().end();
    console.log(failures ? `\n${failures} проверок не прошли` : '\nВсе проверки пройдены');
    process.exit(failures ? 1 : 0);
  });
