create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

-- Идемпотентно добавляем недостающие колонки — безопасно и для новой БД,
-- и для базы, где таблица users уже была создана в старом, урезанном виде.
alter table users add column if not exists last_name text;
alter table users add column if not exists first_name text;
alter table users add column if not exists patronymic text;
alter table users add column if not exists address text;
alter table users add column if not exists password_hash text;
alter table users add column if not exists provider text not null default 'password';
alter table users add column if not exists provider_id text;
alter table users add column if not exists avatar text;
alter table users add column if not exists role text not null default 'user';
alter table users add column if not exists status text not null default 'active';
alter table users add column if not exists email_verified boolean not null default false;
alter table users add column if not exists email_verify_code_hash text;
alter table users add column if not exists email_verify_expires timestamptz;
alter table users add column if not exists updated_at timestamptz;
create unique index if not exists idx_users_provider_id on users(provider, provider_id) where provider_id is not null;

create table if not exists password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_password_resets_user_id on password_resets(user_id);

create table if not exists trees (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id),
  name text not null,
  description text,
  visibility text not null default 'private',
  created_at timestamptz not null default now()
);

-- Доступ на просмотр дерева, выданный владельцем другому зарегистрированному
-- пользователю по email. Только чтение — на запись (add/edit/delete) эта
-- таблица нигде не влияет, все write-маршруты по-прежнему проверяют owner_id.
create table if not exists tree_access (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  granted_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  unique(tree_id, user_id)
);

-- Входящий ящик пользователя. Только получение — отправлять сообщения другому
-- пользователю вручную нельзя, строки появляются автоматически (выдан доступ
-- к дереву) или от администрации сайта (sender_id = null — системное).
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references users(id) on delete cascade,
  sender_id uuid references users(id),
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists persons (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  living_status text not null default 'unknown',
  privacy_status text not null default 'tree_members',
  created_at timestamptz not null default now()
);

create table if not exists person_names (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references persons(id) on delete cascade,
  given_name text,
  surname text,
  patronymic text,
  maiden_name text,
  language text,
  is_primary boolean not null default true
);

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  family_type text not null default 'partnership'
);

create table if not exists family_members (
  family_id uuid not null references families(id) on delete cascade,
  person_id uuid not null references persons(id) on delete cascade,
  role text not null,
  primary key (family_id, person_id, role)
);

create table if not exists places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text,
  latitude numeric,
  longitude numeric,
  historical_names jsonb not null default '[]'
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  person_id uuid references persons(id) on delete cascade,
  family_id uuid references families(id) on delete cascade,
  event_type text not null,
  date_original text,
  date_from date,
  date_to date,
  date_precision text not null default 'exact',
  place_id uuid references places(id),
  description text,
  confidence numeric check (confidence between 0 and 1)
);

create table if not exists sources (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  title text not null,
  source_type text not null,
  repository text,
  author text,
  publication_date text,
  url text
);

create table if not exists citations (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references sources(id) on delete cascade,
  event_id uuid references events(id) on delete cascade,
  person_id uuid references persons(id) on delete cascade,
  page text,
  record_number text,
  image_number text,
  transcription text,
  quote text,
  accessed_at timestamptz
);

create table if not exists relationships (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  from_person_id uuid not null references persons(id) on delete cascade,
  to_person_id uuid not null references persons(id) on delete cascade,
  relation_type text not null,
  created_at timestamptz not null default now(),
  unique(tree_id, from_person_id, to_person_id, relation_type)
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  person_id uuid references persons(id) on delete set null,
  original_name text not null,
  stored_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- Фотоархив: подпись и дата съёмки (опционально) для отображения в галерее.
alter table documents add column if not exists description text;
alter table documents add column if not exists taken_date text;
create table if not exists change_log (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  actor_id uuid not null references users(id),
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);

-- ARCHIVE CATALOG (Архивная база) — общий для всех пользователей каталог
-- находок: церковные книги, посемейные списки, похозяйственные списки и
-- т.п., не привязан к конкретному дереву.
create table if not exists archive_records (
  id uuid primary key default gen_random_uuid(),
  record_type text not null,
  title text not null,
  settlement text,
  region text,
  year_from int,
  year_to int,
  repository text,
  fond_number text,
  confession text,
  digital_copy_available boolean not null default false,
  url text,
  notes text,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists idx_archive_records_type on archive_records(record_type);

-- COMMUNITY: форум, блог, события, эксперты — общие для всех пользователей,
-- не привязаны к дереву.
create table if not exists forum_topics (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'general',
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists forum_posts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references forum_topics(id) on delete cascade,
  author_id uuid not null references users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_forum_posts_topic on forum_posts(topic_id);

create table if not exists blog_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  author_id uuid not null references users(id) on delete cascade,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists community_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_date date,
  location text,
  url text,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists experts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialization text,
  region text,
  bio text,
  contact_email text,
  contact_url text,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ДНК: карточка теста пользователя + вручную вносимые совпадения
-- (полноценный разбор сырых генетических файлов — отдельная, гораздо более
-- крупная задача, здесь не реализуется).
create table if not exists dna_profiles (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  person_id uuid references persons(id) on delete set null,
  testing_company text not null,
  kit_reference text,
  tested_at date,
  notes text,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Загруженный сырой файл теста (raw data, обычно .txt/.csv от 23andMe/AncestryDNA/MyHeritage) —
-- переиспользуем общую таблицу documents, а не заводим отдельное хранилище.
alter table dna_profiles add column if not exists raw_file_document_id uuid references documents(id) on delete set null;
-- Y-гаплогруппа отцовской линии. Вносится вручную по отчёту лаборатории
-- (MyHeritage/FamilyTreeDNA/23andMe показывают её в личном кабинете).
alter table dna_profiles add column if not exists y_haplogroup text;
-- Результат разбора загруженного сырого файла (первый этап конвейера):
-- какой компанией сделан файл, сколько маркеров всего и сколько по Y-хромосоме.
alter table dna_profiles add column if not exists raw_vendor text;
alter table dna_profiles add column if not exists raw_status text;
alter table dna_profiles add column if not exists raw_snp_count int;
alter table dna_profiles add column if not exists raw_y_snp_count int;
alter table dna_profiles add column if not exists raw_y_called_count int;
alter table dna_profiles add column if not exists raw_analyzed_at timestamptz;

create table if not exists dna_matches (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references dna_profiles(id) on delete cascade,
  matched_name text not null,
  estimated_relationship text,
  shared_cm numeric,
  shared_segments int,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists idx_dna_matches_profile on dna_matches(profile_id);

-- OCR: распознанный текст загруженных фото/сканов (Tesseract, бесплатно, без внешнего API).
alter table documents add column if not exists ocr_text text;
alter table documents add column if not exists ocr_status text not null default 'none';

-- Пол персоны — используется для подписей «Отец/Мать», «Сын/Дочь», «Брат/Сестра» и авто-подстановки
-- пола при добавлении супруга. Nullable: у людей, созданных до этого поля, значение не установлено.
alter table persons add column if not exists sex text check (sex in ('male','female'));

-- Аватар персоны: ссылка на документ-фото + сохранённое кадрирование (панорама/зум),
-- чтобы редактор кадрирования отдавал тот же вид, что человек настроил в прошлый раз.
alter table persons add column if not exists avatar_document_id uuid references documents(id) on delete set null;
alter table persons add column if not exists avatar_offset_x real not null default 50;
alter table persons add column if not exists avatar_offset_y real not null default 50;
alter table persons add column if not exists avatar_scale real not null default 100;

-- PLANS SYSTEM
create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price numeric not null check (price >= 0),
  currency text not null default 'EUR',
  max_people int,
  max_trees int,
  max_sources int,
  features jsonb not null default '[]',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists user_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  plan_id uuid not null references plans(id),
  status text not null default 'active',
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  payment_id text,
  created_at timestamptz not null default now(),
  unique(user_id, plan_id)
);

-- Insert default plans if not exist
insert into plans (name, price, currency, max_people, max_trees, max_sources, features, is_active)
values
  ('Free', 0, 'EUR', 100, 1, 10, '["forum", "search"]'::jsonb, true),
  ('Pro', 49, 'EUR', 500, 5, 50, '["forum", "search", "archive", "export"]'::jsonb, true),
  ('Max', 99, 'EUR', null, null, null, '["forum", "search", "archive", "export", "dna", "unlimited"]'::jsonb, true)
on conflict (name) do nothing;

-- Create indexes
create index if not exists idx_user_plans_user_id on user_plans(user_id);
create index if not exists idx_user_plans_status on user_plans(status);
create index if not exists idx_plans_is_active on plans(is_active);

-- Точность даты события (рождение/смерть): «точно» или «приблизительно».
-- Nullable — старые записи трактуются как «точно» на фронтенде по умолчанию.
alter table events add column if not exists date_precision text check (date_precision in ('exact','approx'));

-- Детали брака прямо на связи «супруг»: дата/место свадьбы и текущий статус отношений.
alter table relationships add column if not exists marriage_date text;
alter table relationships add column if not exists marriage_place text;
alter table relationships add column if not exists status text check (status in ('married','divorced','widowed'));

-- Автоматическое сравнение ДНК-тестов между пользователями.
-- Участие выключено по умолчанию: тест сравнивается с чужими только после
-- явного согласия владельца. Сам файл при этом другим пользователям недоступен.
alter table dna_profiles add column if not exists share_for_matching boolean not null default false;
-- Путь к нормализованному набору генотипов (двоичный, 6 байт на маркер).
alter table dna_profiles add column if not exists genotype_path text;
alter table dna_profiles add column if not exists genotype_snp_count int;
alter table dna_profiles add column if not exists genotype_built_at timestamptz;
alter table dna_profiles add column if not exists match_status text;

-- Рассчитанные совпадения отличаются от внесённых вручную флагом is_auto,
-- поэтому пересчёт никогда не затирает записи, сделанные пользователем.
alter table dna_matches add column if not exists matched_profile_id uuid references dna_profiles(id) on delete cascade;
alter table dna_matches add column if not exists segment_count int;
alter table dna_matches add column if not exists relationship_key text;
alter table dna_matches add column if not exists is_auto boolean not null default false;
alter table dna_matches add column if not exists computed_at timestamptz;
create unique index if not exists uq_dna_matches_auto on dna_matches(profile_id, matched_profile_id) where is_auto;
create index if not exists idx_dna_profiles_sharing on dna_profiles(share_for_matching) where share_for_matching;
alter table dna_matches add column if not exists largest_segment_cm numeric;

-- Лента активности: кто что изменил в дереве. Пишется на изменяющих маршрутах,
-- читается владельцем и теми, кому открыт просмотр.
create table if not exists activity_log (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text,
  created_at timestamptz not null default now()
);
create index if not exists idx_activity_tree on activity_log(tree_id, created_at desc);

-- Приглашения в дерево по почте для тех, кто ещё не зарегистрирован.
-- Когда приглашённый регистрируется с этим адресом, доступ выдаётся автоматически.
create table if not exists tree_invitations (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references trees(id) on delete cascade,
  email text not null,
  invited_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique(tree_id, email)
);
create index if not exists idx_invitations_email on tree_invitations(email) where accepted_at is null;

-- Сравнение ДНК включено по умолчанию: новый тест сопоставляется сразу после
-- загрузки, без действий пользователя. Отказаться можно снятием галочки.
alter table dna_profiles alter column share_for_matching set default true;
update dna_profiles set share_for_matching = true where share_for_matching = false;

-- Пометки на карточке совпадения: звёздочка и «новое» до первого открытия.
alter table dna_matches add column if not exists is_favorite boolean not null default false;
alter table dna_matches add column if not exists viewed_at timestamptz;

-- Главное лицо древа: от него строится раскладка вниз к потомкам
-- и вверх к предкам, от него же считается ограничение по поколениям.
alter table trees add column if not exists root_person_id uuid references persons(id) on delete set null;
