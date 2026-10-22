-- 031_forum_edit_search_reports.sql
-- Форум: отметка правки, триграммный поиск по темам и сообщениям, жалобы.
-- Миграция только добавляет; повторный прогон безопасен. Существующие строки не меняются.

alter table forum_topics add column if not exists edited_at timestamptz;
alter table forum_posts add column if not exists edited_at timestamptz;

-- pg_trgm уже создаётся миграцией 013; повтор безопасен.
create extension if not exists pg_trgm;
create index if not exists idx_forum_topics_title_trgm on forum_topics using gin (lower(title) gin_trgm_ops);
create index if not exists idx_forum_posts_body_trgm on forum_posts using gin (lower(body) gin_trgm_ops);

-- Жалоба относится к теме или сообщению и остаётся историей модерации после
-- удаления цели или аккаунта жалующегося (решение владельца 22.10.2026): ссылки
-- обнуляются, а тип и выдержка цели хранятся в самой жалобе.
create table if not exists forum_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references users(id) on delete set null,
  topic_id uuid references forum_topics(id) on delete set null,
  post_id uuid references forum_posts(id) on delete set null,
  target_type text not null,
  target_excerpt text,
  reason text not null,
  details text,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_by uuid references users(id) on delete set null,
  constraint forum_reports_target_type_chk check (target_type in ('forum_topic', 'forum_post')),
  constraint forum_reports_target_chk check (topic_id is null or post_id is null),
  constraint forum_reports_excerpt_chk check (target_excerpt is null or char_length(target_excerpt) <= 200),
  constraint forum_reports_reason_chk check (reason in ('spam', 'abuse', 'living_person_data', 'off_topic', 'other')),
  constraint forum_reports_status_chk check (status in ('new', 'reviewing', 'resolved', 'rejected')),
  constraint forum_reports_details_chk check (details is null or char_length(details) <= 500)
);
create unique index if not exists uq_forum_reports_reporter_topic on forum_reports(reporter_id, topic_id) where topic_id is not null;
create unique index if not exists uq_forum_reports_reporter_post on forum_reports(reporter_id, post_id) where post_id is not null;
create index if not exists idx_forum_reports_queue on forum_reports(status, created_at desc);
