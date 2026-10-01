import { getDb } from './db.js';

// Id людей и событий, присланные в запросе к дереву, обязаны принадлежать
// этому же дереву. Проверка «дерево моё» (assertTree) этого не гарантирует:
// без неё к своему дереву можно было прицепить человека из чужого и затем
// прочитать его через родословную (аудит 01.10.2026, п. 4).

function notFound(code) {
  const e = new Error(code);
  e.status = 404;
  return e;
}

/** Все непустые id из списка — люди этого дерева, иначе 404 PERSON_NOT_FOUND. */
export async function assertPersonsInTree(treeId, ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return;
  const { rows } = await getDb().query(
    'select count(*)::int as n from persons where tree_id=$1 and id = any($2::uuid[])',
    [treeId, wanted]
  );
  if (rows[0].n !== wanted.length) throw notFound('PERSON_NOT_FOUND');
}

/** Непустой id — событие этого дерева, иначе 404 EVENT_NOT_FOUND. */
export async function assertEventInTree(treeId, eventId) {
  if (!eventId) return;
  const { rows } = await getDb().query('select 1 from events where id=$1 and tree_id=$2', [eventId, treeId]);
  if (!rows[0]) throw notFound('EVENT_NOT_FOUND');
}
