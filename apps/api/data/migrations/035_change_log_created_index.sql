-- 035_change_log_created_index.sql
-- Индекс журнала изменений по времени (решение владельца 23.10.2026: журнал админки —
-- таблица в расчёте на 100 000+ записей).
--
-- У change_log был только первичный ключ: страница журнала (order by created_at desc,
-- id desc), подсчёт по датам и очистка старше 7 дней (D59) читали всю таблицу.
-- Индекс ровно под эту сортировку. Номера 030–034 заняты веткой claude/dna-consent.
--
-- Миграция только добавляет индекс (регламент, раздел 0). Мигратор выполняет файл
-- в транзакции, поэтому без concurrently: на время построения запись в change_log ждёт.
--
-- Откат (только по команде владельца):
--   drop index if exists change_log_created_idx;

create index if not exists change_log_created_idx on change_log (created_at desc, id desc);
