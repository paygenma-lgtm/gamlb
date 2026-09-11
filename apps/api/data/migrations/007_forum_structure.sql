-- 007_forum_structure.sql
-- Региональная структура форума: семь разделов вместо свободной строки
-- в forum_topics.category, конфессия отдельным необязательным тегом.
--
-- Раздел (category) хранится латинским идентификатором из
-- apps/api/src/forumSections.js. Подписи на RU/DE/EN живут в коде, а не в базе:
-- переименование раздела не должно требовать миграции.
--
-- Старый рубрикатор «Пруссия → провинции → регирунгсбецирки» снимается: столбцы
-- subcategory и place и их составной индекс удаляются. Столбцы остались в живой
-- базе после отката кода 21.08.2026 и с тех пор никем не читаются.
--
-- Темы, раздел которых не входит в новый список (в том числе значение по
-- умолчанию 'general' и идентификаторы старого рубрикатора), переносятся
-- в «Царскую Россию» — общий начальный период переселения. Ничего не удаляется.
--
-- Миграция идемпотентна: повторный прогон безопасен.

-- Конфессия: одна на тему, необязательная. Пустое значение — внеконфессиональное
-- обсуждение, поэтому null допустим и никаким значением-заглушкой не заменяется.
alter table forum_topics add column if not exists confession text;

-- Ограничения снимаются до переноса данных: под старым check ограничением
-- update на новые идентификаторы не прошёл бы.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'forum_topics'::regclass and contype = 'c'
             and (pg_get_constraintdef(oid) like '%category%'
               or pg_get_constraintdef(oid) like '%confession%') loop
    execute format('alter table forum_topics drop constraint %I', c);
  end loop;
end $$;

-- Значение по умолчанию снимается на время переноса и ставится заново ниже.
alter table forum_topics alter column category drop default;

update forum_topics
   set category = 'tsarist_russia'
 where category is null
    or category not in ('prussia', 'tsarist_russia', 'volga',
                        'old_samara', 'new_samara', 'turkestan', 'saratov');

update forum_topics
   set confession = null
 where confession is not null
   and confession not in ('mennonites', 'lutherans', 'baptists', 'catholics', 'orthodox');

alter table forum_topics alter column category set default 'tsarist_russia';
alter table forum_topics alter column category set not null;

alter table forum_topics add constraint forum_topics_category_chk
  check (category in ('prussia', 'tsarist_russia', 'volga',
                      'old_samara', 'new_samara', 'turkestan', 'saratov'));

alter table forum_topics add constraint forum_topics_confession_chk
  check (confession is null
      or confession in ('mennonites', 'lutherans', 'baptists', 'catholics', 'orthodox'));

-- Старый рубрикатор Пруссии. Составной индекс по этим столбцам отдельно
-- удалять не нужно: Postgres сносит индекс вместе с любым его столбцом.
alter table forum_topics drop column if exists subcategory;
alter table forum_topics drop column if exists place;

-- Списки тем всегда читаются с фильтром по разделу и сортировкой по свежести.
create index if not exists idx_forum_topics_category on forum_topics(category, created_at desc);
create index if not exists idx_forum_topics_confession on forum_topics(confession);
