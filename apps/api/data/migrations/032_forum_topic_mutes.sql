-- 032_forum_topic_mutes.sql
-- Отказ от уведомлений об ответах в теме (решение владельца 22.10.2026).
-- Миграция только добавляет; повторный прогон безопасен. Это настройка пользователя,
-- а не история: при удалении темы или аккаунта строка удаляется вместе с ними.

create table if not exists forum_topic_mutes (
  user_id uuid not null references users(id) on delete cascade,
  topic_id uuid not null references forum_topics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
create index if not exists idx_forum_topic_mutes_topic on forum_topic_mutes(topic_id);
