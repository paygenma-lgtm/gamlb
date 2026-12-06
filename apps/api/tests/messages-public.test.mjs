// sendMessage: единственная вставка в messages. Без базы: подменный клиент.
// Запуск: node --test apps/api/tests/messages-public.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const { sendMessage } = await import('../src/messagesPublic.js');
const fake = (rows) => { const calls = []; return { calls, query: async (sql, params) => { calls.push({ sql, params }); return { rows }; } }; };

test('sendMessage: обычная вставка, отправитель и тело по умолчанию null, возвращает строку', async () => {
  const client = fake([{ id: 'm1', created_at: 'now' }]);
  const result = await sendMessage(client, { recipientId: 'R', title: 'T' });
  assert.deepEqual(result, { id: 'm1', created_at: 'now' });
  assert.match(client.calls[0].sql, /^insert into messages\(recipient_id,sender_id,title,body\) values\(\$1,\$2,\$3,\$4\) returning id, created_at$/);
  assert.deepEqual(client.calls[0].params, ['R', null, 'T', null]);
});

test('sendMessage: с отправителем и телом', async () => {
  const client = fake([{ id: 'm2' }]);
  await sendMessage(client, { recipientId: 'R', senderId: 'S', title: 'T', body: 'B' });
  assert.deepEqual(client.calls[0].params, ['R', 'S', 'T', 'B']);
});

test('sendMessage: onlyIfRecipientActive проверяет статус получателя, а пустой ответ даёт null', async () => {
  const client = fake([]);
  const result = await sendMessage(client, { recipientId: 'R', title: 'T', body: 'B', onlyIfRecipientActive: true });
  assert.equal(result, null);
  assert.match(client.calls[0].sql, /where exists \(select 1 from users where id = \$1 and coalesce\(status, 'active'\) = 'active'\)/);
  assert.deepEqual(client.calls[0].params, ['R', null, 'T', 'B']);
});

test('sendMessage: без onlyIfRecipientActive проверки статуса нет', async () => {
  const client = fake([{ id: 'm' }]);
  await sendMessage(client, { recipientId: 'R', title: 'T' });
  assert.doesNotMatch(client.calls[0].sql, /users/);
});

test('вне messagesPublic.js нет insert into messages', () => {
  const dir = new URL('../src/', import.meta.url);
  const offenders = readdirSync(dir).filter((f) => /\.[cm]?js$/.test(f) && f !== 'messagesPublic.js')
    .filter((f) => /insert\s+into\s+(public\.)?messages\b/i.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(offenders, []);
});
