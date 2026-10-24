-- 031_dna_consent_grants.sql
-- Три отдельных согласия на ДНК-набор (WORK_PLAN, Безопасность, 1.26; этап 2, слова владельца 18.10.2026).
--
-- dna_consent_grants — записи о согласиях трёх видов, не объединённых в одну галочку:
--   rights      — «я владелец загружаемых данных либо имею законное право их использовать»
--                 (нужно при загрузке файла);
--   storage     — «согласен на хранение ДНК-файла для генеалогического исследования»
--                 (нужно при загрузке файла);
--   disclosure  — «разрешаю раскрытие моего профиля тем, с кем найдено совпадение»
--                 (владелец и название дерева, общие фамилии показываются совпавшему, только если
--                 раскрытие дано у обеих сторон пары).
-- Согласие на сравнение остаётся в dna_consents (миграция 030) и от этих трёх не зависит.
-- Повторное согласие после отзыва — новая запись, прежняя остаётся историей; активная запись
-- каждого вида на набор не более одной.
--
-- Миграция только добавляет таблицу и индексы. Существующие наборы, файлы и совпадения не меняются;
-- согласия задним числом не проставляются. У существующих наборов раскрытия нет: поля владельца и
-- дерева у совпавших скрываются, пока обе стороны не дадут его. Уже загруженные файлы остаются.
--
-- Удаление набора, дерева или аккаунта удаляет и записи согласий вместе с набором. Хранить ли
-- доказательство согласия дольше — решение владельца, требует проверки юристом.
--
-- Порядок выкладки: бэкап «ИТОГ OK» → эта миграция (после 030) → пересборка api.
--
-- Откат (только по команде владельца):
--   drop table if exists dna_consent_grants;

create table if not exists dna_consent_grants (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null references dna_profiles(id) on delete cascade,
  kind            text not null check (kind in ('rights', 'storage', 'disclosure')),
  user_id         uuid references users(id) on delete set null,
  consent_version text not null,
  given_at        timestamptz not null default now(),
  withdrawn_at    timestamptz,
  check (withdrawn_at is null or withdrawn_at >= given_at)
);

create unique index if not exists uq_dna_consent_grants_active on dna_consent_grants (profile_id, kind) where withdrawn_at is null;
create index if not exists dna_consent_grants_user_idx on dna_consent_grants (user_id);
