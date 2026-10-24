// «Семья» двух пользователей — общее дерево: владелец или строка tree_access у обоих. Вычисляется запросом
// и нигде не записывается (AGENTS §6). Используется профилями участников (profiles.js) и выдачей фото
// (avatarAccess.js).

import { getDb } from './db.js';

// $1 — зритель, $2 — массив uuid; возвращает те из них, кто «семья» зрителю.
export const FAMILY_SQL = `
  select x.id from unnest($2::uuid[]) as x(id)
   where exists (
     select 1 from trees t
      where (t.owner_id = $1 or exists (select 1 from tree_access a where a.tree_id = t.id and a.user_id = $1))
        and (t.owner_id = x.id or exists (select 1 from tree_access b where b.tree_id = t.id and b.user_id = x.id)))`;

export async function familyOf(viewerId, ids) {
  if (!ids.length) return new Set();
  const { rows } = await getDb().query(FAMILY_SQL, [viewerId, ids]);
  return new Set(rows.map((r) => r.id));
}
