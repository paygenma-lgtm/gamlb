// Владелец временного древа для тестов с базой (tests/db).
//
// Если в базе есть пользователи, древо создаётся на первого из них, как и
// раньше. На только что созданной копии пользователей нет: тогда тест заводит
// своего временного владельца и удаляет его в release(), после своего древа.
// Чужих временных владельцев тест не берёт: тот файл удалит своего вместе с
// деревьями.

import { randomUUID } from 'node:crypto';

const PREFIX = 'tmp-tree-owner-';

export async function acquireTreeOwner(db) {
  const existing = await db.query(
    "select id from users where coalesce(email, '') not like $1 order by created_at limit 1",
    [`${PREFIX}%`]);
  if (existing.rows[0]) return { id: existing.rows[0].id, release: async () => {} };

  const created = await db.query(
    "insert into users(email, name, role, status) values($1, 'Временный владелец тестов', 'user', 'active') returning id",
    [`${PREFIX}${randomUUID()}@example.test`]);
  const id = created.rows[0].id;
  return { id, release: async () => { await db.query('delete from users where id = $1', [id]); } };
}
