-- 027_admin_files.sql
-- Архив документов в разделе «БД» панели администратора (решение владельца 17.10.2026):
-- PDF, Excel (.xlsx, .xls) и Word (.docx, .doc) хранятся как есть, без разбора.
--
-- Файл лежит в папке загрузок сервера (UPLOAD_DIR/admin-files), в таблице — его учёт:
-- исходное имя, тип, объём, SHA-256, кто и когда загрузил. Удаление только мягкое:
-- deleted_at и deleted_by, файл на диске остаётся и восстанавливается. Удаление аккаунта
-- загрузившего не стирает запись: ссылка обнуляется. Один и тот же файл (SHA-256)
-- хранится один раз — уникальный индекс, в том числе при одновременной загрузке.
--
-- Миграция только добавляет таблицу (регламент, раздел 0).
--
-- Откат (только по команде владельца): drop table if exists admin_files;

create table if not exists admin_files (
  id           uuid primary key default gen_random_uuid(),
  file_name    text not null,
  extension    text not null,
  mime_type    text not null,
  size_bytes   bigint not null,
  sha256       text not null,
  storage_name text not null unique,
  uploaded_by  uuid references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  deleted_by   uuid references users(id) on delete set null
);

create index if not exists admin_files_created_idx on admin_files (created_at desc);
create unique index if not exists admin_files_sha256_key on admin_files (sha256);
