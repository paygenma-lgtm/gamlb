# Миграции базы данных

Состояние хранится в таблице `schema_migrations`:

```sql
schema_migrations(
  version    text primary key,
  checksum   text not null,
  applied_at timestamptz not null default now()
)
```

Файлы читаются из `apps/api/data/migrations`, начальная схема — `apps/api/data/schema.sql`
под версией `000_schema.sql`. Порядок применения — по имени файла, поэтому номер
в начале имени обязателен.

## Правила

- Каждая миграция выполняется в отдельной транзакции. Упавшая миграция
  откатывается целиком и не попадает в журнал; следующие не выполняются.
- Повторный запуск идемпотентен: применённые версии пропускаются.
- Применённая миграция неизменяема. Если файл изменился после применения,
  запуск останавливается с указанием обеих контрольных сумм. Исправление
  вносится новым файлом с большим номером.
- При обычном старте сервера миграции не применяются. Сервер только пишет в лог,
  если есть неприменённые или изменённые файлы.
- На базе, где схема уже развёрнута прежним способом, `000_schema.sql`
  отмечается как применённая без повторного выполнения.

## schema.sql зафиксирован

После первого применения на production начальная схема записана как
`000_schema.sql` вместе со своей контрольной суммой. Runner сверяет её при
каждом `status` и `up`, поэтому любая правка файла остановит все миграции.

**Изменения схемы вносятся только новыми файлами. Занятые номера и порядок выдачи следующего — `docs/migrations-registry.md` (номер выдаёт главный агент, AGENTS §5а).**
`apps/api/data/schema.sql` не редактируется.

Зафиксированная сумма:

```
11afd93a46e0e4a42d7a38f9cf0cca7d3e8bdfcb5a14c61dc7a463ef4810e0f1
```

Она продублирована в `apps/api/tests/schema-frozen.test.mjs`, поэтому правка
будет замечена тестом в репозитории, а не на сервере во время развёртывания.

## Имена файлов

Формат обязателен: `^\d{3}_[a-z0-9_]+\.sql$`, например `005_add_place_notes.sql`.
Имя задаёт порядок применения, поэтому проверяется до выполнения: файл с другим
именем встал бы в неожиданное место очереди. Номер трёхзначный — это оставляет
запас до 999 и не ломает сортировку при переходе через десятки и сотни.

## Состояние начальной схемы

Перед применением runner проверяет наличие ключевых таблиц из `schema.sql`:
`users`, `trees`, `tree_access`, `persons`, `person_names`, `families`,
`family_members`, `relationships`, `events`, `places`, `sources`, `citations`,
`documents`. Возможны три исхода:

| Найдено | Что происходит |
|---|---|
| ни одной | `000_schema.sql` выполняется обычным образом |
| все | `000_schema.sql` отмечается применённым без выполнения |
| часть | `status` и `up` останавливаются с кодом 1, перечисляя найденные и отсутствующие таблицы; в `schema_migrations` ничего не пишется |

Третий случай означает сломанное или недоразвёрнутое состояние базы. Молча
пропустить начальную схему нельзя: журнал утверждал бы, что она применена.

Обход предусмотрен на случай, когда состояние заведомо верное:

```
docker compose exec -T api node scripts/migrate.js up --force-baseline
```

По умолчанию флаг выключен, факт его применения пишется в лог предупреждением.
С этим флагом `schema.sql` не пропускается, а выполняется: он идемпотентен
(`create table if not exists`) и достраивает недостающие таблицы. Отметить его
применённым, не выполнив, значило бы записать в журнал неправду.

## Команды

Внутри контейнера:

```
docker compose exec api node scripts/migrate.js status
docker compose exec api node scripts/migrate.js up --dry-run
docker compose exec api node scripts/migrate.js up
docker compose exec api node scripts/migrate.js check
```

Одной строкой с сервера:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T api node scripts/migrate.js status
```

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T api node scripts/migrate.js up --dry-run && docker compose exec -T api node scripts/migrate.js up
```

Из PowerShell на своей машине, если нужен только просмотр состояния:

```
ssh root@85.215.67.118 "cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T api node scripts/migrate.js status"
```

**Права.** Приложение подключается к базе ролью `gamlb_app`, которая не может создавать и менять
таблицы (`ops/db/app-role.sql`). Команды `status`, `check` и `up --dry-run` только читают и работают
из контейнера как есть. Для `up` (и `up --force-baseline`) нужен владелец схемы: передайте его адрес
в `DATABASE_URL` для этой одной команды, например
`docker compose exec -T -e DATABASE_URL=postgresql://gamlb:gamlb@postgres:5432/gamlb api node scripts/migrate.js up`.
Права на созданные миграциями таблицы роль приложения получает сама.

`check` возвращает код 1 при расхождении контрольных сумм — годится для
проверки перед развёртыванием.

## Тесты

```
node --test apps/api/tests/db/migrator.test.mjs
node --test apps/api/tests/schema-frozen.test.mjs
```

Тесты запускаются в репозитории, а не в production-образе: каталог `tests`
в образ не копируется. `migrator.test.mjs` работает на временных файлах и
собственных таблицах, данные приложения не затрагивает; без `DATABASE_URL`
набор пропускается. `schema-frozen.test.mjs` базу не требует.
