-- 046_documents_integrity.sql
-- Stage 4, item 1: a stored document keeps its original and can prove it.
-- Additive only: two new columns, two named CHECK constraints and one trigger.
-- No existing row is changed. Old rows keep sha256 NULL until
-- scripts/backfill-document-hashes.js fills it (the migration does not read files).
-- Rollback: a new migration dropping the trigger, the function, the constraints and the columns.

alter table documents add column if not exists sha256 text;
alter table documents add column if not exists ingest_status text not null default 'accepted';

-- Named constraints, not inline CHECKs: ADD COLUMN IF NOT EXISTS ... CHECK does nothing
-- when the column already exists, which left other CHECKs of this schema uncreated.
alter table documents
  add constraint documents_sha256_format check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
alter table documents
  add constraint documents_ingest_status_known check (ingest_status in ('accepted'));

-- The original file is written once. Description, date, person, thumbnail, OCR fields
-- and the DNA flags stay editable. An empty sha256 may be filled once.
create function documents_guard_original() returns trigger
    language plpgsql
    as $$
begin
    if new.storage_path is distinct from old.storage_path
       or new.stored_name is distinct from old.stored_name
       or new.size_bytes is distinct from old.size_bytes
       or new.mime_type is distinct from old.mime_type
       or (old.sha256 is not null and new.sha256 is distinct from old.sha256) then
        raise exception 'DOCUMENT_ORIGINAL_IMMUTABLE' using errcode = '23000';
    end if;
    return new;
end;
$$;

create trigger documents_guard_original before update on documents
    for each row execute function documents_guard_original();
