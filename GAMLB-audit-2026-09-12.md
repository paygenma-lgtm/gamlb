# GAMLB — аудит проекта по состоянию на 12.09.2026

**Источник:** архив `12_09_2026.zip` (рабочий каталог `GAMLB-master` с `.git`, HEAD `8cae56a`, ветка `main`). `node_modules` и `dist` не разбирались. Всё ниже — по прочитанному коду, с указанием файла и строки. Ничего в репозитории не изменено.

**Что проверялось:** структура и объём; `apps/api` (маршруты, middleware, SQL, обработка ошибок, загрузки, секреты); `apps/web` (Docker, nginx, XSS-стоки, хранение сессии); `apps/web-tree` (strict, `any`, чистота раскладки, связь с API); схема БД и миграции; тесты (`test:host` запущен); зависимости (`npm audit` по lock-файлам); `ops/`, compose, документация.

**Обозначения:** 🔴 — чинить до Этапа 2Б или до открытия сайта; 🟠 — в план ближайших этапов; 🟡 — гигиена, при случае; ✅ — подтверждено, повторно не «чинить». Пометка *(известно, §14.6)* — уже записано в `AGENTS.md`, здесь только подтверждение по коду.

---

## 1. Сводка

| № | Приоритет | Находка | Где |
|---|---|---|---|
| 1 | 🔴 | Секрет JWT по умолчанию из `docker-compose.yml` **проходит** проверку длины ≥32 — при отсутствии `JWT_SECRET` в `.env` сервер молча стартует с публично известным ключом | `docker-compose.yml:24`, `apps/api/src/server.js:66` |
| 2 | 🔴 | `apps/web-tree` не отправляет CSRF-заголовок — все POST/PATCH/DELETE прототипа получат 403 от текущего API | `apps/web-tree/src/shared/api/client.ts:29–38`, `apps/api/src/csrf.js:155–160` |
| 3 | 🔴 | `DELETE /api/trees/:treeId` — физическое удаление дерева, 36 `on delete cascade` сносят персон, связи, события, документы | `apps/api/src/genealogy.js` (`router.delete('/trees/:treeId')`), `apps/api/data/schema.sql` |
| 4 | 🔴 | Журнал действий администратора — JSON-файл **внутри контейнера**, не на томе: стирается при каждой пересборке `api` | `apps/api/src/admin.js:10–25`, `docker-compose.yml` (тома) |
| 5 | 🟠 | Оба Dockerfile ставят зависимости без lock-файла (`COPY package.json` + `npm install`) — сборка невоспроизводима, `npm audit` на сервере видит не то, что локально | `apps/api/Dockerfile:7–8`, `apps/web/Dockerfile:3–5` |
| 6 | 🟠 | `npm audit` (prod): `api` — 2 high (`multer`, `nodemailer`), 5 moderate; `web` — 2 high (`vite`, `nanoid`), 3 moderate; `web-tree` — 0. Все high с доступным исправлением | lock-файлы |
| 7 | 🟠 | `genealogy.js` — 19 строк длиннее 300 символов, одна — 3068; покрытия тестами нет. Это фундамент Этапа 2Б | `apps/api/src/genealogy.js:57,166,168,172,174,282,295,352` |
| 8 | 🟠 | В `apps/api/src` лежит 588 строк мёртвого фронтенда (React-компоненты, `main.jsx`, `styles.css`), которые копируются в образ API | `apps/api/src/main.jsx`, `components/TreeView/*`, `data/treeData.js`, `utils/treeUtils.js` |
| 9 | 🟠 | Документы расходятся с кодом: маршруты `/trees/:id/people`, а не `/persons`; миграции `000_schema.sql` + `002–011`, файла `001` никогда не было; `MIGRATIONS.md` говорит «новые файлы с 005» | `AGENTS.md §14.1, §14.2`, план 2Б, `apps/api/MIGRATIONS.md` |
| 10 | 🟡 | Мусор в рабочем каталоге (не в git): пустой файл `docker`, пустая папка `C:GAMLBbackups` | корень репозитория |
| 11 | 🟡 | `apps/api/.env.example` описывает несуществующие настройки: `DB_FILE=./data/users.json`, `RUN_MIGRATIONS=true`; `apps/api/data/users.json` (`[]`) нигде не читается | `apps/api/.env.example`, `apps/api/data/users.json` |
| 12 | 🟡 | `packages/domain/schema.sql` — старая схема на 11 таблиц, кодом не используется (только упоминания в комментариях) | `packages/domain/schema.sql` |
| 13 | 🟡 | `apps/web/package.json`: `vite` и `@vitejs/plugin-react` в `dependencies`, а не `devDependencies` | `apps/web/package.json` |
| 14 | 🟡 | HSTS и CSP не выставляются ни nginx контейнера, ни `helmet()` по умолчанию — если их не добавляет прокси Plesk, их нет | `apps/web/nginx.conf`, `apps/api/src/server.js:76` |

---

## 2. Безопасность

### 2.1 🔴 Секрет JWT по умолчанию проходит проверку

`docker-compose.yml:24`:
```
JWT_SECRET: ${JWT_SECRET:-change-this-secret-to-a-long-random-value}
```
Запасное значение — 41 символ. Проверка в `server.js:66` требует только `length >= 32`, поэтому при пустом или отсутствующем `.env` сервер **стартует**, а не падает, и подписывает сессии ключом, который лежит в открытом репозитории. Любой, кто читал репозиторий, может выписать себе куку любого пользователя.

Сейчас на сервере `.env` есть (сторож его читает), так что риск реализуется только при потере/переезде `.env` — например, при варианте B Этапа 2А или при восстановлении из бэкапа без `.env`. Правка одной строки: убрать запасное значение из compose (`${JWT_SECRET:?JWT_SECRET is required}`), либо в `server.js` отвергать известные плейсхолдеры. **Связано с планом 1.8 (смена секретов).**

### 2.2 🔴 Прототип древа не проходит CSRF

`csrf.js:148–160`: для всех не-GET запросов обязателен заголовок `x-csrf-token`, равный куке `gamlb_csrf`. `apps/web-tree/src/shared/api/client.ts` шлёт только `Content-Type` и `credentials: 'include'`. Значит «добавить персону» и «добавить связь» — критерий приёмки 2Б — сегодня невозможны на этом клиенте: ответ будет `403 CSRF_TOKEN_MISSING`. В `apps/web/csrf.js` уже есть рабочий обёртчик (96 вызовов через него против 14 «сырых» `fetch`). Это первая задача внутри 2Б.2 («как получает сессию»), а не «мелочь при интеграции».

### 2.3 🔴 Физическое удаление дерева одним запросом

`genealogy.js` содержит `router.delete('/trees/:treeId')`, а также `delete` персон, связей, документов. В схеме 36 `on delete cascade`, `deleted_at` нет нигде *(известно, §14.6 — «мягкого удаления нет»)*. Новое здесь — **что именно открыто пользователю**: удаление всего дерева со всеми данными без подтверждения на сервере и без следа. По правилу 7 («данные неприкосновенны») это прямое противоречие. Пока пользователь один — риск операционный (случайный клик), после открытия регистрации — необратимая потеря чужих данных. Не выключать эндпоинт молча (STOP-правило), но 4.2 (soft-delete) стоит поднять выше Этапа 5.

### 2.4 🔴 Журнал администратора живёт до первой пересборки

`admin.js:10`: `auditFile = ./data/admin-audit.json`, внутри контейнера, в `/app/data`. На том в compose вынесен только `/app/data/uploads`. Каждый `docker compose build api && up -d api` создаёт новый контейнер без этого файла — журнал (до 500 записей) теряется. Это же основа Б.1 («история изменений») — сейчас она не переживает деплой. Вариант: таблица в Postgres новой миграцией (обратимо, не трогает данные) или отдельный том.

### 2.5 ✅ Подтверждено по коду, повторно не чинить

- `helmet()` стоит на все ответы (`server.js:76`); nginx дублирует `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` в каждом `location` — правильно, потому что `add_header` в `location` отменяет верхние.
- `express.json({ limit: '100kb' })`, `Cache-Control: no-store` на всём `/api` (`server.js:82–85`).
- Rate limiting: `/api/auth` 60/15 мин, `verify-email`/`reset-password` 20/15 мин (`server.js:95–97`).
- CSRF: HMAC-токен, сравнение `safeEqual`, проверка до маршрутов (`csrf.js`).
- SQL: все места с шаблонными строками — константные фрагменты (`USER_COLUMNS`, `visWhere` из двух литералов по `req.user`, имена колонок в `sets.push`); пользовательский ввод везде через `$n`. Инъекций не найдено.
- `JWT_SECRET` и `GOOGLE_CLIENT_ID` проверяются при старте; сессия в httpOnly-куке; `web-tree` токен в `localStorage` не хранит.
- `ops/gamlb-check.sh` читает `.env` без `source`, секреты в лог не пишет.
- Пустых `catch` в API нет: три коротких `catch` (`dnaFile.js:44`, `admin.js:113`, `dnaQueue.js:62`) осмысленны и прокомментированы. `console.log` — один, в `mailer.js:32`, по делу (SMTP не настроен). `TODO/FIXME` — ноль.

### 2.6 🟡 HSTS и CSP

`helmet()` без опций в v7 ставит HSTS только если считает соединение защищённым, а CSP — с «дефолтной» политикой, которая в этом проекте почти наверняка отключена прокси или не долетает. Nginx контейнера HSTS не добавляет. Проверить ответ живого сайта (`curl -I https://gamlb.org`): если Plesk добавляет `Strict-Transport-Security` — пункт закрыт; если нет — одна строка в `nginx.conf`. CSP — отдельная работа, после Этапа 3.

### 2.7 Загрузки *(известно, §14.6)*

Подтверждено: `genealogy.js:25` и `user-avatar.js:39` — только MIME; `community.js:46` — MIME + расширение. Приоритет низкий, как и записано.

---

## 3. Сборка, деплой, зависимости

### 3.1 🟠 Сборка без lock-файла

`apps/api/Dockerfile:7–8` и `apps/web/Dockerfile:3–5` копируют только `package.json` и делают `npm install`. Lock-файлы есть (`apps/api/package-lock.json`, `apps/web/package-lock.json`), но в образ не попадают. Следствия: на сервере каждый раз ставится «свежее совпадающее с `^`», локальный `npm audit`/`npm test` проверяют другой набор версий, откат коммита не откатывает зависимости. Правка: `COPY package.json package-lock.json ./` + `npm ci --omit=dev`. Противоречит `AGENTS.md §5.9` («фиксировать версии lock-файлом»).

### 3.2 🟠 `npm audit` по lock-файлам (только prod-зависимости)

| Пакет | Где | Уровень | Суть | Исправление |
|---|---|---|---|---|
| `multer` | api | high | DoS через имена полей multipart; утечка дескрипторов при оборванной загрузке | есть, minor-версия |
| `nodemailer` | api | high | письмо на чужой домен при конфликте разбора адреса; инъекция SMTP-команды через `envelope.size` | есть |
| `vite` | web | high | path traversal в dev-сервере; `launch-editor` на Windows | есть; в проде не работает (nginx отдаёт статику), риск для домашнего `vite dev` |
| `nanoid` | web | high | бесконечный цикл при `size=0` | есть; транзитивная, сборочная |
| moderate | api 5, web 3 | — | — | — |

Известная запись §14.6 «12 уязвимостей: 8 moderate, 4 high» совпадает. `web-tree` — чисто. Обновление `multer` и `nodemailer` — одна задача, отдельный коммит, проверка на копии (загрузка документа, письмо подтверждения).

### 3.3 🟠 Мёртвый фронтенд внутри образа API

`apps/api/src/main.jsx` (146 строк) импортирует `./domain/sampleData`, `./admin.jsx`, `./google-auth.jsx` — таких файлов в `apps/api/src` нет; вместе с `components/TreeView/*.jsx`, `data/treeData.js`, `utils/treeUtils.js`, `styles.css` и четырьмя `.css` это 588 строк, которые ничто в API не импортирует (проверено `grep` по `src`). `Dockerfile` делает `COPY src ./src` — всё это уезжает в боевой образ. Безвредно для работы, но по правилу 2.9 — мусор. Удаление — только с твоего «да» (STOP-правило про удаление файлов).

### 3.4 🟡 Прочее

- `apps/web/package.json`: `vite`, `@vitejs/plugin-react` в `dependencies`. В образ они не попадают (второй stage — nginx), но `npm audit --omit=dev` считает их боевыми.
- `apps/api/Dockerfile:16` — `COPY .env.example ./.env.example` внутрь образа: не секрет, но и не нужно.
- `apps/api/data/genetic-map-grch37.json` копируется в образ вместе с `data` — уместно, ДНК-модуль заморожен, но данные нужны при разморозке.
- `server.js:517`: `express.static('../public')` — каталога `public` в `apps/api` нет; строка мёртвая.

---

## 4. Код: API

### 4.1 🟠 `genealogy.js` нечитаем

389 строк, из них 19 длиннее 300 символов; строка 166 — 3068 символов (обработчик в одну строку: `try{…}catch(e){…}`). Это единственный файл ядра, без которого древо не работает, и единственный (вместе с `auth.js`), у которого нет тестов *(известно, §14.4)*. Для Этапа 2Б это означает: любая правка эндпоинтов `/trees/:id/people|relationships|documents` — правка вслепую. Предложение: до 2Б переформатировать файл **без изменения поведения** (только переносы строк, `git diff -w` должен быть пустым по смыслу) и добавить тесты на 3–4 маршрута, которые будет звать новое древо. Отдельная задача, отдельный коммит.

### 4.2 Обработчик ошибок (`server.js:518–524`)

Работает *(известно, §14.7)*. Одно замечание: для статусов ≠ 500 наружу уходит `error.message` как есть. Свои ошибки в коде — коды вида `PERSON_NOT_FOUND`, это нормально. Но ошибка библиотеки со `status` 400–499 и человекочитаемым текстом (например, `zod` вне `try`, или `pg` с `status`) утечёт текстом. Не дыра, а неаккуратность: белый список кодов или проверка `error.expose` решит.

### 4.3 `plansRouter` / `searchRouter` *(известно, §14.6)*

Подтверждено: `server.js:493–494` монтирует их без `requireUser`, `search.js:315–316` читает `req.user`. ТЗ на `attachUser` (план 5.0.1) остаётся в силе.

---

## 5. Код: `apps/web`

- `main.jsx` — 4778 строк, `i18n.jsx` — 2422 *(известно, план 10.1)*. `index.html` — 306 КБ, 8 `<script>`: лендинг целиком в одном файле; nginx жмёт его (комментарий в `nginx.conf` про 320→80 КБ верен).
- XSS-стоки: `innerHTML` только в `header.js:125,427` и только `= ''` (очистка). `dangerouslySetInnerHTML` не используется. ✅
- `localStorage`: язык, `gamlb_last_tree_id`, флаг `gamlb_had_session`, метка активности сторожа. Токенов нет. ✅
- CSRF-обёртка `csrf.js` используется 96 раз; 14 «сырых» `fetch(` — стоит проверить, что все они GET (не проверял каждый).
- `session-guard.js`: тест на хосте проходит, 1 час бездействия *(§14.7)*. ✅
- Старые копии `main.jsx.bak-*` удалены *(план 1.6)*; `.bak` в архиве нет ни одного, включая `layout.ts.bak-202609031825` из плана. ✅

---

## 6. Код: `apps/web-tree`

- `tsconfig.json`: `strict: true` плюс `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters` — строже, чем требует §4. ✅
- `any`, `@ts-ignore`, `@ts-expect-error`, `TODO` — ноль вхождений. ✅
- `layout.ts` (11.7 КБ): `Math.random`, `Date.now`, `new Date` не используются — чистота по §4 соблюдена. ✅
- Вложенных `children: []` в модели нет (только React-`children`). ✅
- Зависимости: `reactflow`, `@tanstack/react-query`, `zustand`, `zod`, `react-hook-form`, `@hookform/resolvers`; dev — `tailwindcss`, `postcss`, `autoprefixer`, `typescript`, `vite`. Все объявлены в `package.json` пакета. Заметь: `autoprefixer` и `postcss` уже стоят здесь — к развилке 5.
- **Связь с сайтом** (2Б.1–2Б.3): `main.tsx:10` берёт `treeId` из пути `/tree/<uuid>`; сессии, `/api/auth/me`, выбора дерева нет. **CSRF — см. 2.2.**
- Расхождение с документами: клиент ходит в `/api/trees/:id/people`, план и `AGENTS.md §14.1` пишут `/persons`. Реальные маршруты — `/people` (`genealogy.js`, 29 маршрутов, список в приложении А).

---

## 7. База данных и миграции

- Начальная схема `000_schema.sql` (= `apps/api/data/schema.sql`, 28 таблиц) + миграции `002–011`. **Файла `001` нет и не было** (`git log --all` по `001*` — пусто). `AGENTS.md §14.2` пишет «001–011» — неверно; runner идёт по именам, дыра в нумерации ему не мешает. `MIGRATIONS.md` говорит «изменения только новыми файлами `005` и далее» — устарело, следующий номер `012`.
- 36 `on delete cascade`, `deleted_at`/`is_deleted` — нет нигде *(известно)*. 31 `delete from` в API: `place-catalog.js` 8, `community.js` 6, `genealogy.js` 5, остальное по 1–2.
- Индексы: 13 в базовой схеме, 7 в `002_search`, 16 в `003_place_catalog`, ещё 8 в форумных. По FK на `persons`/`events`/`relationships` — есть в базовой схеме (не проверял каждую пару).
- `schema-frozen.test.mjs` сверяет контрольную сумму `schema.sql` — хороший предохранитель; на хосте без `pg` он падает на импорте `db.js` (см. §8), в контейнере копии должен проходить.
- `packages/domain/schema.sql` — 11 таблиц, старый вариант. В коде не импортируется (4 упоминания «packages/domain» — в комментариях `forumSections.js`, `colonyHeadings.js`). Кандидат на удаление — с твоего «да».

---

## 8. Тесты

`npm run test:host` запущен здесь без `node_modules`: **43 из 48 проходят**; 5 «падений» — только `ERR_MODULE_NOT_FOUND` (`pg`, `sharp` и т. п.), то есть не ошибки кода, а отсутствие установки в моей среде. Реальный результат даст твой запуск на компьютере.

Проходят без зависимостей: `tree-logic` (логика раскрытия линий, 40+ проверок), `session-guard`, `pure`, `migrator`-часть `schema-frozen`.

Без покрытия *(известно, §14.4)*: `auth.js`, `genealogy.js`. Добавлю от себя: `csrf.js` покрыт, `search.js`, `admin.js`, `backup.js`, `gedcom.js` — нет. Приоритет по §10: аутентификация и права → `auth.js` и `admin.js` (`requireAdmin`, `isAdminUser`) первыми.

---

## 9. Инфраструктура и эксплуатация

- `docker-compose.yml`: пароль Postgres `gamlb`/`gamlb` открытым текстом *(известно, план 1.8)*; порт 8080 только на `127.0.0.1` ✅; `healthcheck` у Postgres ✅; у `api` и `web` healthcheck нет — сторож компенсирует снаружи.
- `docker-compose.test.yml`: корректно изолирован (имена, порт, база с «test», своя кука). `build: ./apps/api` / `./apps/web` — строится из рабочего каталога, значит 2А.4 «сборка из ветки» — это `git checkout` + `test:up`, кода не требует.
- `ops/test-refresh.ps1`: `psql … -v ON_ERROR_STOP=0` — ошибки восстановления не останавливают скрипт и не меняют его итог «Готово». Итоговая проверка считает три таблицы из 48. Для достоверности копии стоит хотя бы считать ошибки в выводе `psql`.
- `ops/gamlb-check.sh`: секреты из `.env`, в лог не попадают ✅.
- Плановые задания внутри процесса API (`setInterval`) — нет ✅; очередь ДНК стартует после `listen` (`server.js:544+`) — заморожено.

---

## 10. Документация и репозиторий

- `AGENTS.md` v1.2 в HEAD; §14.8 всё ещё «250 персон» и «подписка 49–59 €» — противоречит плану 12.09 (500, оплата снята). §14.1 `/persons` → `/people`; §14.2 «001–011» → «000 + 002–011».
- `README.md`, `README-ADMIN.md`, `CHANGES-2026-08-19.md` — от 21.08, до git и до переезда на Plesk-каталог. В `README.md` нет ни `scp`, ни `/opt/gamlb`, ни `docker compose` — он просто не описывает текущий деплой. Не вредит, но новый исполнитель начнёт с него.
- `apps/api/.env.example`: `DB_FILE=./data/users.json`, `RUN_MIGRATIONS=true`, `ADMIN_AUDIT_FILE` — первые два не читаются кодом (миграции при старте отключены, `server.js:527–529`), `users.json` не читается никем.
- Рабочий каталог: пустой файл `docker` (`git status` → `??`) и пустая папка `C:GAMLBbackups` — следы команд PowerShell с потерянными `\`. Удалить руками.
- `.gitignore` полон для текущих нужд; `apps/web-tree/package-lock.json` в git — правильно.

---

## 11. Что рекомендую сделать до Этапа 2Б (в порядке приоритета)

1. **2.1** — убрать запасной `JWT_SECRET` из `docker-compose.yml` (одна строка) и закрыть 1.8 (смена секретов).
2. **2.4** — журнал администратора в Postgres (новая миграция `012`) или на том; иначе первое же «кто удалил» после 2Б без ответа.
3. **3.1** — `npm ci` по lock-файлам в обоих Dockerfile; **3.2** — обновить `multer`, `nodemailer`; проверить на копии.
4. **4.1** — переформатировать `genealogy.js` без изменения поведения + тесты на маршруты, которые будет звать древо.
5. **2.2** — в ТЗ 2Б.2 первым пунктом: CSRF-заголовок в `apiFetch` (по образцу `apps/web/csrf.js`).
6. **§10** — синхронизировать `AGENTS.md §14.1/14.2/14.8`, `MIGRATIONS.md`, план (Этап 2А, `/people`).
7. **3.3, 7, 10** — удалить мёртвые файлы (`apps/api/src/*.jsx`, `components/`, `data/treeData.js`, `utils/treeUtils.js`, `styles.css`, `users.json`, `packages/domain`, стрёмные `docker`/`C:GAMLBbackups`) — **только с явного «да»**.

**2.3 (физическое удаление дерева)** — не в списке «до 2Б», потому что это Этап 4.2 (soft-delete) и требует миграции с изменением поведения API. Но его стоит поднять выше Этапа 5, а не держать в «Администрировании».

---

## 12. Что не проверялось

- Ответ живого сайта (заголовки HSTS/CSP от Plesk, реальные версии в контейнере) — нет доступа.
- Каждый из 31 `delete from` и 14 «сырых» `fetch(` — только счёт, не разбор.
- Логика `dna*.js` (7 модулей, заморожено).
- `main.jsx` (4778 строк) и `i18n.jsx` по содержанию — только по размеру и стокам.
- Доступность с клавиатуры (§7) — по коду не оценить.
- Тесты, требующие `pg`/`sharp` — не установлены в моей среде.

---

## Приложение А — реальные маршруты `genealogy.js` (для ТЗ 2Б)

```
GET    /trees
POST   /trees
PATCH  /trees/:treeId
DELETE /trees/:treeId
GET    /trees/:treeId/people
POST   /trees/:treeId/people
PATCH  /trees/:treeId/people/:personId
PATCH  /trees/:treeId/people/:personId/avatar
DELETE /trees/:treeId/people/:personId
GET    /trees/:treeId/people-list
GET    /trees/:treeId/relationships
POST   /trees/:treeId/relationships
PATCH  /trees/:treeId/relationships/:relationshipId
DELETE /trees/:treeId/relationships/:relationshipId
GET    /trees/:treeId/relatives
GET    /trees/:treeId/ancestry
GET    /trees/:treeId/descendancy
GET    /trees/:treeId/documents
POST   /trees/:treeId/documents
PATCH  /trees/:treeId/documents/:documentId
DELETE /trees/:treeId/documents/:documentId
GET    /trees/:treeId/documents/:documentId/file
GET    /trees/:treeId/documents/:documentId/thumbnail
POST   /trees/:treeId/documents/:documentId/ocr
GET    /trees/:treeId/access
POST   /trees/:treeId/access
DELETE /trees/:treeId/access/:userId
GET    /trees/:treeId/export/gedcom
POST   /trees/:treeId/import/gedcom
```
Все — за `requireUser` (`server.js:503`).
