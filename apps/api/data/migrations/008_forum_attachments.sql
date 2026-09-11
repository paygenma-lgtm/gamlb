-- 008_forum_attachments.sql
-- Вложения к сообщениям форума.
--
-- Отдельная таблица, а не documents: у documents столбец tree_id обязателен,
-- он привязывает файл к дереву, а форум общий и живёт вне деревьев.
--
-- storage_path — путь к оригиналу на диске, thumbnail_path — путь к миниатюре
-- (только для изображений, у остальных типов null). Файлы удаляются кодом
-- явным обходом: каскад базы уносит строки, но не файлы.
--
-- Миграция идемпотентна: повторный прогон безопасен.

create table if not exists forum_attachments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references forum_posts(id) on delete cascade,
  uploaded_by uuid not null references users(id) on delete cascade,
  original_name text not null,
  stored_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  storage_path text not null,
  thumbnail_path text,
  created_at timestamptz not null default now()
);

-- Вложения всегда читаются вместе с сообщениями одной темы.
create index if not exists idx_forum_attachments_post on forum_attachments(post_id);
