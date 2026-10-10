-- 019_grandma_number.sql
-- Номер человека в GRANDMA (Genealogical Registry and Database of Mennonite
-- Ancestry), там он пишется как «#1605340».
--
-- Решение владельца (10.10.2026): поле «GRANDMA №» в форме правки карточки
-- рядом с «Приватность». Миграция только добавляет колонку: существующие
-- строки получают null, ни одна запись не меняется (регламент, раздел 0).
-- Хранится текстом без «#», только цифры: номер не участвует в расчётах, а
-- текст не теряет ведущие нули, если они когда-нибудь встретятся.
--
-- Откат: alter table persons drop column if exists grandma_number;

alter table persons add column if not exists grandma_number text
  check (grandma_number is null or grandma_number ~ '^[0-9]{1,10}$');
