-- 025_gm_import_admin.sql
-- Раздел «БД» панели администратора (D48): кто и с каким размером файла загрузил
-- справочник GRanDMA, и мягкое удаление загрузки целиком с восстановлением.
--
-- Справочник удаляется только мягко (решение владельца 12.10.2026, D05): у загрузки
-- ставится deleted_at, у её людей и семей — deleted_at и номер загрузки, которая их
-- скрыла (deleted_import_id). Восстановление возвращает ровно эти записи и не трогает
-- скрытых поштучно по запросу. Значения записей справочника не меняются.
--
-- Миграция только добавляет колонки и индексы (регламент, раздел 0).
--
-- Откат (только по команде владельца):
--   alter table gm_imports drop column if exists uploaded_by, drop column if exists file_size_bytes,
--     drop column if exists deleted_at, drop column if exists deleted_by;
--   alter table gm_persons drop column if exists deleted_import_id;
--   alter table gm_families drop column if exists deleted_import_id;

alter table gm_imports add column if not exists uploaded_by uuid references users(id) on delete set null;
alter table gm_imports add column if not exists file_size_bytes bigint;
alter table gm_imports add column if not exists deleted_at timestamptz;
alter table gm_imports add column if not exists deleted_by uuid references users(id) on delete set null;

alter table gm_persons add column if not exists deleted_import_id bigint;
alter table gm_families add column if not exists deleted_import_id bigint;

create index if not exists gm_persons_import_idx on gm_persons (import_id);
create index if not exists gm_families_import_idx on gm_families (import_id);
create index if not exists gm_persons_deleted_import_idx on gm_persons (deleted_import_id) where deleted_import_id is not null;
create index if not exists gm_families_deleted_import_idx on gm_families (deleted_import_id) where deleted_import_id is not null;
