-- 029_login_events.sql
-- Входы с IP и страной (решение владельца D50, 17.10.2026).
--
-- login_events — каждый успешный вход: кто, каким способом (пароль, Google, сразу после
-- подтверждения почты), полный IP и код страны по локальному файлу DB-IP. У неудачных
-- входов (login_failures, миграция 024) появляется код страны.
--
-- Срок хранения — 30 дней: записи старше удаляются физически раз в сутки (исключение
-- из AGENTS §6 по прямой команде владельца, D50). IP — персональные данные: срок,
-- копии баз и запись в политике конфиденциальности требуют проверки юристом.
--
-- Миграция только добавляет колонку и таблицу (регламент, раздел 0). Удаление аккаунта
-- не теряет запись до конца срока: user_id обнуляется.
--
-- Откат (только по команде владельца):
--   drop table if exists login_events; alter table login_failures drop column if exists country;

alter table login_failures add column if not exists country text;

create table if not exists login_events (
  id         bigserial primary key,
  user_id    uuid references users(id) on delete set null,
  method     text not null,
  ip         text,
  country    text,
  created_at timestamptz not null default now()
);

create index if not exists login_events_created_idx on login_events (created_at desc);
create index if not exists login_events_user_idx on login_events (user_id);
