-- no-tx
-- Индексы для запросов дерева по tree_id без учёта удалённых записей
-- (genealogy.js: /people, /relationships; dnaQueue.js; peopleList.js).
-- concurrently не блокирует запись и не может идти внутри транзакции,
-- поэтому файл выполняется мигратором без begin/commit (см. migrator.js, NO_TX_HEADER).
-- if not exists — чтобы повторный запуск после обрыва был безопасен.
create index concurrently if not exists persons_tree_id_active_idx
  on persons (tree_id)
  where deleted_at is null;

create index concurrently if not exists relationships_tree_id_active_idx
  on relationships (tree_id)
  where deleted_at is null;
