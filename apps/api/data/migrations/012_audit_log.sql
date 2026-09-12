-- 012_audit_log.sql
-- Общий журнал событий: действия администратора и пользователей.
--
-- До этой миграции журнал администратора лежал в JSON-файле внутри контейнера
-- (data/admin-audit.json) и терялся при каждой пересборке образа api.
-- Таблица заложена под целевую панель («Журнал действий», «Активность
-- пользователя», «Последние действия» на главной): actor_id — любой
-- пользователь, target_type/target_id — над чем действие, tree_id — если
-- событие внутри дерева, details — подробности в jsonb.
--
-- Внешних ключей намеренно нет: журнал обязан пережить удаление пользователя
-- или дерева (правило «данные сайта неприкосновенны»).
--
-- Миграция только добавляет таблицу; откат — drop table audit_log.
-- Идемпотентна: повторный прогон безопасен.

create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  actor_id    uuid,
  action      text not null,
  target_type text,
  target_id   text,
  tree_id     uuid,
  details     jsonb not null default '{}'::jsonb
);

create index if not exists audit_log_created_at_idx
  on audit_log (created_at desc);

create index if not exists audit_log_tree_idx
  on audit_log (tree_id, created_at desc)
  where tree_id is not null;

create index if not exists audit_log_actor_idx
  on audit_log (actor_id, created_at desc)
  where actor_id is not null;
