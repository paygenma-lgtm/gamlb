-- 024_admin_activity.sql
-- Панель администратора (D48): время последнего входа и журнал неудачных входов.
--
-- last_login_at — для карточки «Активных сегодня»; пишется отдельным запросом при
-- выдаче сессии и не входит в набор колонок пользователя (requireUser его не читает).
-- login_failures — неудачные попытки входа для «Мониторинга безопасности»: введённая
-- почта, найденный аккаунт (если есть), адрес запроса и причина. Адрес — персональные
-- данные: срок хранения и запись в политике конфиденциальности требуют проверки
-- юристом; до проверки цепочки прокси (WORK_PLAN 1.7) адрес может быть адресом прокси.
--
-- Миграция только добавляет колонку и таблицу: ни одна существующая строка не
-- меняется (регламент, раздел 0). Удаление аккаунта не теряет попытку: user_id
-- обнуляется.
--
-- Откат (только по команде владельца):
--   alter table users drop column if exists last_login_at; drop table if exists login_failures;

alter table users add column if not exists last_login_at timestamptz;

create table if not exists login_failures (
  id         bigserial primary key,
  email      text,
  user_id    uuid references users(id) on delete set null,
  ip         text,
  reason     text not null,
  created_at timestamptz not null default now()
);

create index if not exists login_failures_created_idx on login_failures (created_at desc);
