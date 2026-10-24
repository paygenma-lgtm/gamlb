-- 032_email_change_requests.sql
-- Смена адреса электронной почты с подтверждением (слова владельца 18.10.2026).
--
-- email_change_requests — запрос смены: вошедший пользователь с паролем вводит новый адрес и текущий пароль,
-- код из 6 цифр (хеш) уходит на НОВЫЙ адрес. Адрес в users меняется только после верного кода; тогда запрос
-- помечается использованным. Не более одного активного запроса на пользователя (новый запрос закрывает прежний).
-- attempts — число неверных кодов: после 5 запрос закрывается (6 цифр иначе перебираются за миллион попыток).
-- expires_at — срок кода, 30 минут.
--
-- Миграция только добавляет таблицу и индекс. Существующие пользователи и записи не меняются.
-- В таблице лежит new_email — адрес, который ввёл пользователь (возможно, чужой): срок хранения использованных
-- и просроченных записей не определён и требует проверки юристом. При удалении аккаунта строки удаляются каскадом.
--
-- Порядок выкладки: бэкап «ИТОГ OK» → эта миграция → пересборка api. Применять к базам только по отдельному
-- слову владельца; до применения маршруты смены адреса отвечают ошибкой (таблицы нет), остальное работает.
--
-- Откат (только по команде владельца):
--   drop table if exists email_change_requests;

create table if not exists email_change_requests (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  new_email  text not null check (char_length(new_email) <= 254),
  code_hash  text not null,
  attempts   integer not null default 0 check (attempts >= 0),
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_email_change_requests_active on email_change_requests (user_id) where used_at is null;
