-- 026_admin_settings_gedcom.sql
-- Панель администратора (D48, ответы владельца 17.10.2026):
--
-- admin_settings — настройки панели, которые администратор переключает сам. Первая —
-- поиск людей во всех деревьях только для сверки совпадений (разрешён, но может быть
-- выключен). Нет строки — значение по умолчанию в коде.
--
-- gedcom_imports — учёт загрузок GEDCOM пользователями в свои деревья: что, объём,
-- кто, когда, сколько людей и семей. Пишется при каждой новой загрузке; прошлые
-- загрузки не учитывались и задним числом не появятся. Удаление дерева или аккаунта
-- не стирает запись: ссылки обнуляются.
--
-- Миграция только добавляет таблицы (регламент, раздел 0).
--
-- Откат (только по команде владельца): drop table if exists admin_settings, gedcom_imports;

create table if not exists admin_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id) on delete set null
);

create table if not exists gedcom_imports (
  id            bigserial primary key,
  tree_id       uuid references trees(id) on delete set null,
  user_id       uuid references users(id) on delete set null,
  file_name     text not null,
  size_bytes    bigint not null,
  people        integer not null,
  families      integer not null,
  relationships integer not null,
  created_at    timestamptz not null default now()
);

create index if not exists gedcom_imports_created_idx on gedcom_imports (created_at desc);
