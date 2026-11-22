-- 040_jobs.sql
-- Очередь фоновых задач (этап B1, решение владельца 14.11.2026). Сначала на неё переводится только OCR:
-- POST /trees/:treeId/documents/:documentId/ocr ставит задачу и отвечает 202, распознавание идёт в воркере.
--
-- jobs.type          — тип задачи (сейчас только 'ocr'); обработчик типа регистрируется в коде (jobs.js).
-- jobs.payload       — входные данные задачи (для ocr: treeId, documentId), без персональных данных.
-- jobs.status        — queued → running → done | failed. Зависшая running (воркер упал) возвращается в queued.
-- jobs.attempts      — число уже начатых попыток; max_attempts — потолок (по умолчанию 3), после него failed.
-- jobs.run_after     — не раньше этого момента задачу брать (пауза перед повтором).
-- jobs.locked_at     — когда воркер взял задачу; по нему находятся зависшие задачи.
-- jobs.dedupe_key    — защита от дублей: пока есть queued или running задача с тем же ключом, вторая не создаётся
--                      (двойной клик по «Распознать»). После done или failed ключ освобождается.
-- jobs.error         — код ошибки последней неудачной попытки (константа, без текста исключения и путей).
--
-- Миграция только добавляет таблицу и индексы. Существующие таблицы и данные не меняются.
-- Порядок выкладки: бэкап → эта миграция → пересборка api. Код воркера переживает отсутствие таблицы
-- (пишет в журнал код ошибки и ждёт), но маршрут OCR без таблицы отвечает 500. Применять к базам только по
-- отдельному слову владельца.
--
-- Откат (только по команде владельца):
--   drop table if exists jobs;

create table if not exists jobs (
  id           uuid primary key default gen_random_uuid(),
  type         text not null check (char_length(type) between 1 and 40),
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts     integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  run_after    timestamptz not null default now(),
  locked_at    timestamptz,
  dedupe_key   text check (dedupe_key is null or char_length(dedupe_key) between 1 and 200),
  error        text,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);

create index if not exists idx_jobs_queued on jobs (run_after, created_at) where status = 'queued';
create index if not exists idx_jobs_running on jobs (locked_at) where status = 'running';
create unique index if not exists uq_jobs_dedupe_active on jobs (dedupe_key) where dedupe_key is not null and status in ('queued', 'running');
