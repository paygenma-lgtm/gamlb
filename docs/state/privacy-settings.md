# privacy-settings — карточка

Обновлено: 24.10.2026. Роль: главный агент (D63).

**Ветка и база:** `claude/privacy-settings` от `origin/main` 0372f92; рабочая папка
`C:\GAMLB\.claude\worktrees\hungry-ardinghelli-3564d9`.
**Область:** перенос ветки `claude/dna-consent` (23fee5b) в `main` одним коммитом (D65): настройки конфиденциальности
кабинета по снимкам MyHeritage, «Учётная запись», согласия на ДНК (WORK_PLAN 1.26), страница участника, запросы на
присоединение, миграции 030–034. Общие файлы (`server.js`, `store.js`, `i18n.jsx`, `main.jsx`, `styles.css`,
`package.json`) правит главный агент сам.
**Слово владельца:** 24.10.2026 — «Да: бери claude/dna-consent за основу и готовь пересказ переноса в main (без geoip/)»,
затем «Да на пересказ. Ответы: 1 — способ (б), одним коммитом; 2 — да, три скрипта в test:copy и исправить очистку
pp-test-tree; 3 — да, оставить; 4 — да, hasPassword; 5 — да, D65». Снимки MyHeritage владелец прислал заново 24.10.2026.

**Сделано:**
- Код ветки от общей базы 84ee9c0 наложен патчем (`git diff --binary 84ee9c0 23fee5b` без `geoip/`, `STATE.md`,
  `package.json`; `git apply --check` и `git apply` — код 0): 55 файлов, +5683/−180. Файлы 030–034 совпадают с веткой
  побайтно (`git hash-object` против `git rev-parse 23fee5b:<файл>` — все пять True).
- `package.json`: оставлен вариант `main` (шаблоны `test:host`, `tests/db/…`); в `test:copy` добавлены
  `test-email-change.mjs`, `test-profile-prefs.mjs`, `test-join-requests.mjs`.
- `apps/api/scripts/test-profile-prefs.mjs`: очистка удаляет деревья только синтетического владельца (`owner_id`),
  а не любое дерево с именем `pp-test-tree` (как уже в `test-join-requests.mjs`).
- Документы: D65 в `DECISIONS.md`; строки 030–036 реестра миграций; STATE ветки — побайтно в
  `docs/history/STATE-dna-consent-23fee5b.md`, карточка `docs/state/dna-consent.md`; строки в `STATE.md`.

**Новые файлы** (отмечены `git add -N`, входят в коммит): миграции `030_dna_consents.sql`, `031_dna_consent_grants.sql`,
`032_email_change_requests.sql`, `033_profile_preferences.sql`, `034_join_requests.sql`; `apps/api/src/` — `avatarAccess.js`,
`dnaConsent.js`, `dnaConsentGrants.js`, `emailChange.js`, `family.js`, `joinRequests.js`, `joinRules.js`, `profilePrefs.js`,
`profiles.js`; `apps/api/scripts/` — `test-email-change.mjs`, `test-join-requests.mjs`, `test-profile-prefs.mjs`;
`apps/api/tests/` — `auth-me-password-flag`, `dna-consent`, `dna-consent-grants`, `email-change`, `join-requests`,
`profile-prefs`, `profiles-routes` (`.test.mjs`); `apps/web/src/features/` — `cabinet/AccountParts.jsx`, `cabinet/PrivacyPage.jsx`,
`cabinet/accountModel.js`, `cabinet/privacyModel.js`, `dna/consentVersion.js`, `members/MemberPage.jsx`, `members/members.css`;
`apps/web/tests/` — `cabinet-account`, `cabinet-privacy`, `member-page` (`.test.mjs`); `ops/preview-dna.mjs`;
документы — `docs/history/STATE-dna-consent-23fee5b.md`, `docs/state/dna-consent.md`, эта карточка.
**Предложения решений D:** D65 записана главным агентом по ответу владельца «5 — да, D65».

**Проверено (PowerShell 5.1, Windows, без БД):**
- `npm.cmd run test:host` — до переноса на 0372f92 762/762, после 872/872 (расчёт Расчётчика: +110, совпало);
- `npm.cmd run build:web` — успешна;
- `git diff --check` — код 0; `git ls-files geoip` — пусто;
- повторы ключей `i18n.jsx` (скрипт по блокам de/en/ru): по 1026 ключей в блоке, 3078 строк, повторов 0.

**Не проверено:** миграции 030–034 и `check` на `gamlb_test` (8081 сейчас собрана из 53cc7d9, без этих файлов);
сценарии `test:copy` на базе; страницы глазами на сборке из этой ветки; письма (SMTP); боевая.

**Агенты:** Аналитик и Расчётчик — до правки, отчёты получены 24.10.2026, существенных расхождений между ними нет.
Контролёр по итоговому diff 24.10.2026: первый проход — **НЕ ПОДТВЕРЖДАЮ** (D65 называла решениями
владельца детали реализации; плюс 6 мелких замечаний); после правки D65 (части а/б/в) и замечаний повторный проход —
**ПОДТВЕРЖДАЮ** в объёме статической проверки незакоммиченного diff на базе 0372f92, без БД. Коммит, БД, `test:copy`
и вид страниц он не проверял.

**«Позже» (находки Аналитика и Расчётчика, не исправлялись):**
- `/search?type=trees` показывает `owner_name` (настоящее имя) у публичного дерева — настройка «имя по согласию» там не действует (`apps/api/src/search.js:180`);
- админка считает «ДНК открыта» по флагу `share_for_matching`, без согласия, — после 030 число завышено (`apps/api/src/admin.js:320`);
- GDPR-сводка админки не учитывает `email_change_requests`, `profile_comments`, `tree_join_requests`, `dna_consents`;
- тест «миграции только добавляют» (`admin-migrations.test.mjs`) не покрывает 030–034;
- «Позже» и открытые вопросы самой ветки — в `docs/history/STATE-dna-consent-23fee5b.md`.

**Номера миграций:** 030–034 (заняты веткой `claude/dna-consent` с 18.10.2026, реестр). Новых номеров не выдавалось.

**Порядок выкладки (после слияния, отдельное слово владельца):** бэкап «ИТОГ OK» → `migrate.js up --dry-run`
(ожидают 030–034, либо 030–036, если PR #121 ещё не выложен) → `up` → `check` (ожидают 0) → пересборка api и web.
Без миграций новый api запустится, но ДНК, предпочтения, участники и запросы ответят ошибками.

**Блокировки и вопросы владельцу:** слияние по D53 мог бы выполнить Claude, но блокировка контрольных сумм 019–021
и `person_notes` не снята, поэтому сливает владелец;
проверка на 8081 (бэкап → `check` → пересборка → сценарии) — по отдельному «да».
**Слияние `main` (24.10.2026, по слову владельца, главный агент в этой папке):** в ветку влит `origin/main` 880f497 (PR #123: D66–D68, AGENTS §5а) merge-коммитом, без rebase. Конфликты были только в `DECISIONS.md` (D65 оставлена перед D66–D68, D64 — версия `main` с пометкой «Заменено D66») и `STATE.md` (оглавление, «следующий свободный» = D69). Код и миграции слияние не меняло; база выше — 0372f92, после слияния — 880f497. Прежние результаты тестов относились к базе 0372f92; после слияния `npm.cmd run test:host` — 872/872 (PowerShell 5.1, Windows, 24.10.2026). Сборки web и web-tree после слияния не запускались: в этой рабочей папке нет `node_modules`; миграции, БД и `test:copy` не затрагивались.
**Второе слияние `main` (24.10.2026, после слияния PR #124 в 13:06 UTC):** влит `origin/main` 7c52569 вторым merge-коммитом, без rebase; конфликт был только в `STATE.md` (оглавление: «слито» для PR #124 и #123, строки веток, PR #125 открыт). После этого слияния `npm.cmd run test:host` — 872/872 (PowerShell 5.1, Windows, тот же код: PR #124 менял только документы); Контролёр по коммиту `3c1059f` — ПОДТВЕРЖДАЮ по чтению; сборки web и web-tree не запускались, миграции и БД не затрагивались. Вердикт Контролёра на базе 0372f92 выше к двум merge-коммитам не относится. PR #125 открыт владельцем 24.10.2026 13:01 UTC.
**Следующий шаг:** владелец делает push второго merge-коммита в ветку PR #125 и затем сливает его.
