-- 030_dna_consents.sql
-- Отдельное явное согласие на сравнение ДНК (WORK_PLAN, Безопасность, 1.26; слова владельца 18.10.2026).
--
-- dna_consents — запись о согласии на набор: кто дал, какую версию текста принял, когда, и когда
-- отозвал. Сравнение и показ совпадений идут только при активной записи (withdrawn_at is null)
-- и флаге share_for_matching = true. Повторное согласие после отзыва — новая запись, прежняя
-- остаётся историей; активная запись на набор не более одной.
--
-- Миграция только добавляет таблицу и индексы. Существующие наборы и совпадения не меняются;
-- согласия задним числом не проставляются (это была бы подделка согласия, а не перенос).
-- После применения у существующих наборов активных согласий нет: их сравнение и показ
-- совпадений включаются только действием владельца набора.
--
-- Удаление набора, дерева или аккаунта удаляет и запись о согласии вместе с набором.
-- Хранить ли доказательство согласия дольше — решение владельца, требует проверки юристом.
--
-- Порядок выкладки: бэкап «ИТОГ OK» → эта миграция → пересборка api. Код читает dna_consents.
--
-- Откат (только по команде владельца):
--   drop table if exists dna_consents;

create table if not exists dna_consents (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null references dna_profiles(id) on delete cascade,
  user_id         uuid references users(id) on delete set null,
  consent_version text not null,
  given_at        timestamptz not null default now(),
  withdrawn_at    timestamptz,
  check (withdrawn_at is null or withdrawn_at >= given_at)
);

create unique index if not exists uq_dna_consents_active on dna_consents (profile_id) where withdrawn_at is null;
create index if not exists dna_consents_user_idx on dna_consents (user_id);
