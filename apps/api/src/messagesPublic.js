// Публичный интерфейс модуля messages: единственное место, где пишется messages.
//
// Все пять отправителей (личные сообщения, выдача доступа к дереву, решение по запросу
// на присоединение, системное сообщение администратора) вставляли одну и ту же строку.

/**
 * @param {{ query: Function }} client — пул или клиент внутри транзакции.
 * @param {object} message
 * @param {string} message.recipientId
 * @param {string|null} [message.senderId] — null: системное сообщение, без отправителя.
 * @param {string} message.title
 * @param {string|null} [message.body]
 * @param {boolean} [message.onlyIfRecipientActive] — не писать тому, кто удалён или заблокирован.
 * @returns {Promise<{id: string, created_at: Date}|null>} null, если получатель неактивен.
 */
export async function sendMessage(client, { recipientId, senderId = null, title, body = null, onlyIfRecipientActive = false }) {
  const sql = onlyIfRecipientActive
    ? `insert into messages (recipient_id, sender_id, title, body)
       select $1::uuid, $2::uuid, $3::text, $4::text
        where exists (select 1 from users where id = $1 and coalesce(status, 'active') = 'active')
       returning id, created_at`
    : 'insert into messages(recipient_id,sender_id,title,body) values($1,$2,$3,$4) returning id, created_at';
  const { rows } = await client.query(sql, [recipientId, senderId, title, body]);
  return rows[0] || null;
}
