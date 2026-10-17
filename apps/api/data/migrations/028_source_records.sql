-- 028_source_records.sql
-- Записи источника из таблиц Excel архива документов (решение владельца 17.10.2026).
--
-- Строка таблицы (например, перепись 1750 года) сохраняется как запись источника,
-- людей в справочнике она не создаёт. Значения хранятся как записаны в ячейках
-- (raw — все ячейки строки, остальные поля — выбранные колонки как есть). Деревня,
-- взятая из строки-заголовка над жителями, — производное поле: village_row хранит
-- номер строки, из которой она взята. gm_number заполняется, только если GM-#
-- записан одними цифрами; «?», «nm», «-», «123?» не угадываются и остаются только
-- в gm как записано. Связь со справочником GRanDMA — только показ совпадения по
-- номеру, внешнего ключа нет.
--
-- Повторное сохранение того же листа файла не дублирует строки: уникальны
-- (file_id, sheet_name, row_number). Удаление файла мягкое: записи остаются и
-- скрываются вместе с файлом.
--
-- Миграция только добавляет таблицу (регламент, раздел 0).
--
-- Откат (только по команде владельца): drop table if exists source_records;

create table if not exists source_records (
  id              bigserial primary key,
  file_id         uuid not null references admin_files(id) on delete restrict,
  sheet_name      text not null,
  row_number      integer not null,
  village         text,
  village_row     integer,
  name            text,
  gm              text,
  gm_number       text,
  p_number        text,
  father_p_number text,
  comment         text,
  raw             jsonb not null,
  created_by      uuid references users(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (file_id, sheet_name, row_number)
);

create index if not exists source_records_gm_number_idx on source_records (gm_number) where gm_number is not null;
