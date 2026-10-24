-- 036_gm_reference_update.sql
-- Справочник GRanDMA: новый файл — обновление существующей базы, «Удалить» у загрузки
-- физически удаляет её записи (решение владельца 24.10.2026, D60).
--
-- content_hash — хеш содержимого записи (строка, события, заметки, ссылки) из файла:
-- изменённая запись переписывается, неизменённая получает только метку файла.
-- last_import_id — последний файл, в котором запись есть. У записей, загруженных до этой
-- миграции, обе колонки пусты: метка — номер первой загрузки (import_id), первое обновление
-- один раз перепишет их все. Значения существующих строк миграция не меняет.
--
-- Индексы: по метке — для удаления и окна подтверждения; по fam и event_id у заметок
-- и ссылок — без них удаление событий и семей проверяет внешние ключи перебором таблиц.
-- У загрузки — кто удалил, когда и сколько: строка остаётся историей «Удалена».
--
-- Миграция только добавляет колонки и индексы (регламент, раздел 0).
--
-- Откат (только по команде владельца):
--   drop index if exists gm_notes_fam_idx, gm_notes_event_idx, gm_citations_fam_idx, gm_citations_event_idx,
--     gm_persons_last_import_idx, gm_families_last_import_idx;
--   alter table gm_persons drop column if exists content_hash, drop column if exists last_import_id;
--   alter table gm_families drop column if exists content_hash, drop column if exists last_import_id;
--   alter table gm_imports drop column if exists purged_at, drop column if exists purged_by,
--     drop column if exists purged_people, drop column if exists purged_families;

alter table gm_persons add column if not exists content_hash text;
alter table gm_persons add column if not exists last_import_id bigint;
alter table gm_families add column if not exists content_hash text;
alter table gm_families add column if not exists last_import_id bigint;

alter table gm_imports add column if not exists purged_at timestamptz;
alter table gm_imports add column if not exists purged_by uuid references users(id) on delete set null;
alter table gm_imports add column if not exists purged_people integer;
alter table gm_imports add column if not exists purged_families integer;

create index if not exists gm_notes_fam_idx on gm_notes (fam) where fam is not null;
create index if not exists gm_notes_event_idx on gm_notes (event_id) where event_id is not null;
create index if not exists gm_citations_fam_idx on gm_citations (fam) where fam is not null;
create index if not exists gm_citations_event_idx on gm_citations (event_id) where event_id is not null;

create index if not exists gm_persons_last_import_idx on gm_persons ((coalesce(last_import_id, import_id))) where deleted_at is null;
create index if not exists gm_families_last_import_idx on gm_families ((coalesce(last_import_id, import_id))) where deleted_at is null;
