-- 015_public_numbers.sql
-- Сквозной номер у пользователя и у персоны.
--
-- Зачем: uuid нельзя назвать вслух, продиктовать по телефону, написать в
-- письме или набрать в поиске. В генеалогии короткий номер — обычная вещь:
-- в GRANDMA это GM#, и план проекта уже ссылается на такие номера.
--
-- Решение владельца (18.09.2026): номер сквозной по всей базе, а не свой
-- внутри каждого дерева. Одна и та же цифра всегда означает одного и того же
-- человека, поэтому номер годится как ссылка наружу. uuid остаётся первичным
-- ключом и нигде не заменяется: на него смотрят два десятка внешних ключей,
-- адреса вида /tree/<uuid> и весь код. Обратная совместимость полная.
--
-- Устройство: обычная последовательность плюс колонка со значением по
-- умолчанию. Identity не подходит: колонку нужно сначала заполнить у
-- существующих строк и только потом включить выдачу новых значений.
--
-- Существующие строки нумеруются по дате создания — кто раньше появился,
-- у того меньше номер. При совпадении дат порядок доопределяется по id,
-- иначе он зависел бы от физического порядка строк и различался бы на
-- боевой базе и на копии.
--
-- Последовательности привязаны к колонкам (owned by), поэтому откат —
-- это две команды, последовательности уйдут вместе с колонками:
--   alter table users   drop column number;
--   alter table persons drop column number;
--
-- Данные не изменяются и не удаляются: миграция только добавляет колонку.

create sequence if not exists users_number_seq as bigint;
create sequence if not exists persons_number_seq as bigint;

alter table users   add column if not exists number bigint;
alter table persons add column if not exists number bigint;

-- Нумерация уже существующих пользователей.
with ordered as (
  select id, row_number() over (order by created_at, id) as position
    from users
   where number is null
)
update users u
   set number = ordered.position
  from ordered
 where u.id = ordered.id;

-- Нумерация уже существующих персон.
with ordered as (
  select id, row_number() over (order by created_at, id) as position
    from persons
   where number is null
)
update persons p
   set number = ordered.position
  from ordered
 where p.id = ordered.id;

-- Следующий выданный номер продолжает ряд, а не начинает его заново.
select setval('users_number_seq',   coalesce((select max(number) from users), 0)   + 1, false);
select setval('persons_number_seq', coalesce((select max(number) from persons), 0) + 1, false);

alter table users   alter column number set default nextval('users_number_seq');
alter table persons alter column number set default nextval('persons_number_seq');

alter sequence users_number_seq   owned by users.number;
alter sequence persons_number_seq owned by persons.number;

-- Номер обязателен и неповторим: он — публичная ссылка на запись.
create unique index if not exists users_number_key   on users (number);
create unique index if not exists persons_number_key on persons (number);

alter table users   alter column number set not null;
alter table persons alter column number set not null;
