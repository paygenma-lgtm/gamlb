-- 030_forum_rubrics.sql
-- Рубрикатор тем форума: тема может иметь несколько рубрик (листьев дерева из
-- apps/api/src/forumSections.js). Список рубрик закрыт и проверяется на
-- сервере, поэтому справочной таблицы нет. Существующие темы не размечаются.
-- Миграция только добавляет; повторный прогон безопасен.

create table if not exists forum_topic_rubrics (
  topic_id uuid not null references forum_topics(id) on delete cascade,
  rubric_id text not null,
  primary key (topic_id, rubric_id)
);
create index if not exists idx_forum_topic_rubrics_rubric on forum_topic_rubrics(rubric_id);
