-- 020_person_notes.sql
-- Заметки человека и прочие текстовые записи из GRanDMA, которым нет места
-- в имеющихся таблицах, плюс недостающие поля источников.
--
-- Решение владельца (11.10.2026): импорт из GRanDMA берёт все данные;
-- заметки показываются во вкладке «Заметки» боковой панели человека.
-- Миграция только добавляет: новая таблица и новые колонки у sources.
-- Ни одна существующая запись не меняется (регламент, раздел 0).
--
-- person_notes.kind — что это за запись:
--   note        заметка к человеку (NOTE у человека);
--   event_note  заметка к событию (NOTE у BIRT, DEAT, MARR…), event_id задан;
--   refn        код-ссылка GRanDMA (REFN), кроме самого номера GRanDMA — он в persons.grandma_number;
--   chan        дата последнего изменения записи в GRanDMA (CHAN);
--   прочие      тег GEDCOM строчными буквами без «_» (например fgrave) — значение записано как есть.
--
-- Откат:
--   drop table if exists person_notes;
--   alter table sources drop column if exists abbreviation, drop column if exists publication,
--     drop column if exists text_excerpt, drop column if exists note, drop column if exists external_ref;

create table if not exists person_notes (
  id         uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references trees(id) on delete cascade,
  person_id  uuid not null references persons(id) on delete cascade,
  event_id   uuid references events(id) on delete cascade,
  kind       text not null,
  body       text not null,
  created_at timestamptz not null default now()
);

create index if not exists person_notes_person_idx on person_notes (person_id, kind);

alter table sources add column if not exists abbreviation text;
alter table sources add column if not exists publication text;
alter table sources add column if not exists text_excerpt text;
alter table sources add column if not exists note text;
alter table sources add column if not exists external_ref text;

create index if not exists sources_external_ref_idx on sources (tree_id, external_ref);
