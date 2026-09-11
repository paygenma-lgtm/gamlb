-- 010_forum_colonies.sql
-- Меню материнских колоний: три уровня — заголовок → материнская колония →
-- населённый пункт, плюс форма пользовательских предложений и необязательная
-- привязка темы форума к заголовку/селу.
--
-- Названия колоний и сёл — исторические данные (name_de, name_ru), а не текст
-- интерфейса: хранятся как есть, языку интерфейса не подчиняются. Названия
-- 12 заголовков — исключение: это навигационные подписи, они живут в словарях
-- apps/web/src/i18n.jsx под ключами colony-heading-<id> и colony-heading-<id>-period,
-- как и подписи разделов форума. Здесь для заголовка хранится только
-- идентификатор и год начала периода (для «Пруссия» и «Другие» без строгого года).
--
-- Миграция идемпотентна: повторный прогон безопасен.

create table if not exists forum_colony_headings (
  id text primary key,
  display_order integer not null,
  period_year integer,
  period_note text check (period_note is null or period_note in ('before', 'since'))
);

create table if not exists forum_mother_colonies (
  id text primary key,
  heading_id text not null references forum_colony_headings(id) on delete cascade,
  name text not null
);
create index if not exists idx_forum_mother_colonies_heading on forum_mother_colonies(heading_id);

create table if not exists forum_settlements (
  id text primary key,
  mother_colony_id text not null references forum_mother_colonies(id) on delete cascade,
  name_de text,
  name_ru text,
  founded_year integer,
  status text not null default 'confirmed' check (status in ('confirmed', 'needs_verification')),
  -- Хотя бы одно название должно быть известно: запись без обоих названий
  -- бесполезна для поиска и означает ошибку загрузки, а не пробел в данных
  -- (для пробелов есть needs_verification при известном немецком названии).
  check (name_de is not null or name_ru is not null)
);
create index if not exists idx_forum_settlements_mother on forum_settlements(mother_colony_id);

-- Пользовательские предложения новых населённых пунктов. Модерация — тот же
-- паттерн, что у тем и постов: автор или админ, без отдельной роли.
create table if not exists forum_settlement_suggestions (
  id uuid primary key default gen_random_uuid(),
  mother_colony_id text not null references forum_mother_colonies(id) on delete cascade,
  proposed_by uuid not null references users(id) on delete cascade,
  name_de text,
  name_ru text,
  founded_year integer,
  note text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  reviewed_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (name_de is not null or name_ru is not null)
);
create index if not exists idx_forum_settlement_suggestions_status on forum_settlement_suggestions(status, created_at desc);

-- Необязательная привязка темы к колонии: на уровне села (узко) или только
-- заголовка (когда конкретное село ещё не внесено в справочник — раздел
-- «Другие» сейчас как раз в этом положении для 11 из 12 заголовков).
alter table forum_topics add column if not exists colony_heading_id text references forum_colony_headings(id) on delete set null;
alter table forum_topics add column if not exists settlement_id text references forum_settlements(id) on delete set null;
create index if not exists idx_forum_topics_settlement on forum_topics(settlement_id);
create index if not exists idx_forum_topics_colony_heading on forum_topics(colony_heading_id);
