-- Роль приложения gamlb_app: без суперпользователя, без BYPASSRLS, без права
-- создавать и менять таблицы. Задача 15 этапа 3 (решение D5 плана).
--
-- Зачем. До этого api и воркеры подключались ролью gamlb: суперпользователь с
-- BYPASSRLS, владелец всех таблиц. Любая уязвимость в API давала бы полный
-- доступ к кластеру PostgreSQL. Теперь приложение работает ролью gamlb_app,
-- которой разрешены только чтение и запись строк; схему меняет владелец (gamlb)
-- командой node scripts/migrate.js up.
--
-- Как запускать (под владельцем, один раз на базу; повторный запуск безопасен —
-- он обновляет пароль и добавляет права на таблицы, появившиеся с прошлого раза):
--
--   PGOPTIONS="-c gamlb.app_password=$ПАРОЛЬ" psql -U gamlb -d gamlb \
--     -v ON_ERROR_STOP=1 -f ops/db/app-role.sql
--
-- Пароль передаётся параметром сеанса gamlb.app_password, а не аргументом
-- командной строки: так он не попадает в список процессов и в журнал psql.
-- В URL подключения пароль подставляется без кодирования, поэтому в нём должны
-- быть только буквы и цифры (openssl rand -hex 24).
--
-- Что делает скрипт:
--   1. создаёт роль или обновляет её пароль и атрибуты;
--   2. даёт подключение к текущей базе и чтение схемы public;
--   3. даёт SELECT, INSERT, UPDATE, DELETE на все существующие таблицы,
--      представления и материализованные представления и USAGE, SELECT на
--      последовательности;
--   4. задаёт права по умолчанию: всё, что владелец создаст миграциями позже,
--      роль приложения получит сама, без повторного запуска скрипта;
--   5. забирает у роли право менять таблицу schema_migrations: журнал миграций
--      ведёт только владелец.
--
-- Чего скрипт не делает: не меняет владельца таблиц, не трогает пароль роли
-- gamlb и не включает защиту на уровне строк. Функция refresh_search_index()
-- объявлена как security definer и выполняется правами владельца, поэтому
-- обновление поискового индекса работает и под gamlb_app.
--
-- Роли хранятся в кластере, а не в базе, и pg_dump их не сохраняет. При
-- восстановлении копии на чистый сервер этот скрипт нужно выполнить ДО
-- восстановления (см. ops/README.md), иначе строки GRANT из дампа завершатся
-- ошибкой.

do $$
declare
  pwd text := current_setting('gamlb.app_password', true);
begin
  if pwd is null or length(pwd) < 16 then
    raise exception 'Задайте пароль параметром сеанса gamlb.app_password (не короче 16 символов): PGOPTIONS="-c gamlb.app_password=..."';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'gamlb_app') then
    execute format('create role gamlb_app login password %L', pwd);
  else
    execute format('alter role gamlb_app login password %L', pwd);
  end if;

  -- Явно, чтобы повторный запуск исправил роль, у которой атрибуты изменили вручную.
  alter role gamlb_app nosuperuser nobypassrls nocreatedb nocreaterole noreplication inherit;

  execute format('grant connect on database %I to gamlb_app', current_database());
  grant usage on schema public to gamlb_app;
  revoke create on schema public from gamlb_app;

  grant select, insert, update, delete on all tables in schema public to gamlb_app;
  grant usage, select on all sequences in schema public to gamlb_app;

  -- Права на то, что владелец создаст позже (миграции). FOR ROLE — именно та роль,
  -- под которой запущен этот скрипт и которая применяет миграции.
  execute format('alter default privileges for role %I in schema public grant select, insert, update, delete on tables to gamlb_app', current_user);
  execute format('alter default privileges for role %I in schema public grant usage, select on sequences to gamlb_app', current_user);

  if to_regclass('public.schema_migrations') is not null then
    revoke insert, update, delete, truncate on public.schema_migrations from gamlb_app;
  end if;
end
$$;
