-- 023_admin_totp.sql
-- Двухэтапный вход администратора: секрет приложения-аутентификатора (TOTP),
-- признак «включён» и хеши резервных кодов.
--
-- План 2.3н. Секрет хранится зашифрованным (AES-256-GCM, формат v1:iv:tag:ct,
-- ключ из TOTP_ENCRYPTION_KEY или, если не задан, выводится из JWT_SECRET),
-- резервные коды — только хешами SHA-256. Пока totp_enabled = false, колонка
-- с секретом означает «настройка начата, код не подтверждён».
--
-- Миграция только добавляет колонки: у всех существующих строк секрета нет,
-- признак выключен, список кодов пуст. Вход ни у кого не меняется, пока
-- администратор сам не включит двухэтапный вход (регламент, раздел 0).
--
-- Откат:
--   alter table users drop column if exists totp_backup_hashes;
--   alter table users drop column if exists totp_enabled;
--   alter table users drop column if exists totp_secret_enc;

alter table users add column if not exists totp_secret_enc text;
alter table users add column if not exists totp_enabled boolean not null default false;
alter table users add column if not exists totp_backup_hashes jsonb not null default '[]'::jsonb;
