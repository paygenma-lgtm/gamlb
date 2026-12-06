// Публичный интерфейс модуля tree-access: единственное место, где пишется tree_access.
//
// Выдача доступа к дереву — одна и та же вставка в четырёх маршрутах (выдача и приглашение
// по почте, принятие запроса на присоединение, применение приглашений при регистрации).
// Повторная выдача безвредна: строка уже есть — ничего не меняется.

/**
 * @param {{ query: Function }} client — пул или клиент внутри транзакции (доступ выдаётся там, где вызвали).
 * @param {{ treeId: string, userId: string, grantedBy: string }} grant
 */
export async function grantTreeAccess(client, { treeId, userId, grantedBy }) {
  await client.query(
    'insert into tree_access(tree_id,user_id,granted_by) values($1,$2,$3) on conflict (tree_id,user_id) do nothing',
    [treeId, userId, grantedBy]
  );
}
