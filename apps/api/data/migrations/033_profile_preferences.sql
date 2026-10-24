-- 033_profile_preferences.sql
-- Личные предпочтения пользователя: публичный профиль, имя и возраст для не членов семьи, комментарии
-- к профилю (слова владельца 18.10.2026, образец «Мои персональные предпочтения»).
--
-- Все флаги по умолчанию ВЫКЛ: у существующих пользователей поведение сайта не меняется, пока человек сам
-- не включит настройку. Значения существующих колонок не меняются.
--   profile_public           — участники находят и открывают мой профиль (только вошедшие, D13: гостей нет).
--   show_real_name           — показывать display_name тем, кто не в одном дереве со мной; иначе инициалы.
--   display_name             — имя «как показывать»; users.name не переписывается.
--   birth_date               — дата рождения (date, без зоны); нужна для возраста и проверки «не моложе 18».
--                              Никому, кроме самого пользователя, не отдаётся: показывается только диапазон.
--   show_age_range           — показывать диапазон возраста (по 10 лет, 18–19 отдельно).
--   allow_profile_comments   — другие участники могут оставлять комментарии к моему профилю.
--   notify_profile_comments  — письмо о новом комментарии (текст комментария в письмо не входит).
--
-- profile_comments — комментарии; удаление мягкое (deleted_at). При удалении аккаунта автора или владельца
-- профиля строки удаляются каскадом (решение владельца 18.10.2026: каскад, предупреждение в окне удаления).
-- Срок хранения комментариев и даты рождения, показ диапазона возраста и тексты формулировок требуют проверки
-- юристом.
--
-- Миграция только добавляет колонки и таблицу. Порядок выкладки: бэкап «ИТОГ OK» → эта миграция → пересборка
-- api (маршруты читают новые колонки). Применять к базам только по отдельному слову владельца.
--
-- Откат (только по команде владельца):
--   drop table if exists profile_comments;
--   alter table users drop column if exists notify_profile_comments, drop column if exists allow_profile_comments,
--     drop column if exists show_age_range, drop column if exists birth_date, drop column if exists display_name,
--     drop column if exists show_real_name, drop column if exists profile_public;

alter table users add column if not exists profile_public boolean not null default false;
alter table users add column if not exists show_real_name boolean not null default false;
alter table users add column if not exists display_name text check (display_name is null or char_length(display_name) between 1 and 100);
alter table users add column if not exists birth_date date;
alter table users add column if not exists show_age_range boolean not null default false;
alter table users add column if not exists allow_profile_comments boolean not null default false;
alter table users add column if not exists notify_profile_comments boolean not null default false;

create table if not exists profile_comments (
  id              uuid primary key default gen_random_uuid(),
  profile_user_id uuid not null references users(id) on delete cascade,
  author_id       uuid not null references users(id) on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create index if not exists idx_profile_comments_profile on profile_comments (profile_user_id, created_at desc) where deleted_at is null;
create index if not exists idx_profile_comments_author on profile_comments (author_id);
