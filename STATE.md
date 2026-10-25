# GAMLB — состояние: оглавление

Обновлено 25.10.2026. С 24.10.2026 `STATE.md` — короткое оглавление; его ведёт главный агент
(AGENTS §5а, D59). Карточки задач — `docs/state/<ветка без claude/>.md`. Прежний `STATE.md`
(редакция 22.10.2026, 251 строка) дословно, побайтно лежит в `docs/history/STATE-until-2026-10-23.md`:
там живые пункты, «Позже», блокировки, нерешённое 12.10 и порядок выкладки — они не отменены.

## Сейчас

- **Codex, ДНК (D69):** допуск записан (24.10.2026); работа Codex принята главным агентом после пяти проходов Контролёра и
  перенесена на `main` ветками `claude/dna-codex-transfer` — [docs/state/dna-codex-transfer.md](docs/state/dna-codex-transfer.md);
  push, PR и слияние — владелец.

- **Прежние слияния в `main`:** PR #121 (65e6bfb, 08:25 UTC), PR #122 (0372f92, 08:37 UTC), PR #123 (880f497, 12:14 UTC),
  PR #124 (7c52569, 13:06 UTC, запись «слито» в `STATE.md`).
- **GitHub `main`:** 1dd5d6a — PR [#125](https://github.com/paygenma-lgtm/GAMLB-MASTER/pull/125) (перенос `dna-consent`, D65,
  миграции 030–034 как файлы) слит владельцем 2026-10-24 13:09 UTC (`gh pr view 125`, `git rev-parse origin/main`). Статус «слито»,
  не «выложено»: выкладки на боевой не было (по записям сессии; сервер не проверялся), миграции 030–036 к боевой не применялись.
- **Главный агент:** с 24.10.2026 — эта сессия (D63; ветки `claude/admin-search-years-b167ba`, затем `claude/rules-d64`).
  Прежде — сессия ветки `claude/parallel-agents` (история). Проверяющих агентов по работе VS Code и Codex запускает
  главный агент (D66 заменяет D64, 24.10.2026).
- **Правила в `main`:** PR #123 (D66–D68: порядок совместной работы, области Codex, статус «готово») —
  [docs/state/rules-d66.md](docs/state/rules-d66.md); PR #122 (D64, заменена D66) — [docs/state/rules-d64.md](docs/state/rules-d64.md).
- **Ветка `claude/privacy-settings`** слита (PR #125, 1dd5d6a): перенос `claude/dna-consent` (D65) и два слияния `main`;
  карточка — [docs/state/privacy-settings.md](docs/state/privacy-settings.md).
- **Ветка `claude/state-pr125`** от `main` 1dd5d6a: эта запись «слито» (STATE и реестр миграций). Коммит локальный; push и PR — владелец.
- **Исполнитель VS Code:** рабочая папка `C:\Users\saber\GAMLB-vscode` (вне Documents: защита папок Windows закрывает Documents для git),
  ветка `vscode/web-index-split` от 880f497; работа выполнена (7 новых файлов, не закоммичены) и принята главным агентом на этой базе,
  но в интеграцию 25.10.2026 не включена: `index.html` в `main` с тех пор изменился (PR #125). Копии нужно пересоздать от текущего `main`.
- **Интеграционная ветка `integration/2026-10-25`** (локально, от `main` 1dd5d6a): влиты `claude/state-pr125`, `claude/d69-codex-dna`,
  `claude/plan-usage`, `claude/dna-codex-transfer`. `test:host` 957/957, `test:dna` 90/90, `build:web` и `typecheck:tree` успешны;
  Контролёр — ПОДТВЕРЖДАЮ по чтению. Push, PR и слияние — владелец; миграция 037 нигде не применялась.
- **Один следующий шаг:** владелец делает push и PR ветки `integration/2026-10-25`; выкладка PR #121, #125 и интеграции на боевой —
  отдельным решением и планом (бэкап → миграции 030–037 отдельным шагом → пересборка, D12).

## Задачи (карточки)

| Ветка | Роль | Карточка | Статус |
|---|---|---|---|
| `claude/parallel-agents` | главный агент до 24.10.2026 | [docs/state/parallel-agents.md](docs/state/parallel-agents.md) | слито (PR #120), история |
| `claude/admin-search-years-b167ba` | главный агент (D63) | [docs/state/admin-search-years-b167ba.md](docs/state/admin-search-years-b167ba.md) | слито (PR #121, 65e6bfb); на 8081 — сборка из 53cc7d9 (до слияния `main`), 035 и 036 применены на `gamlb_test`; на боевой не выложено |
| `claude/rules-d64` | главный агент (D63) | [docs/state/rules-d64.md](docs/state/rules-d64.md) | слито (PR #122, 0372f92); D64 заменена D66 |
| `claude/rules-d66` | главный агент (D63) | [docs/state/rules-d66.md](docs/state/rules-d66.md) | слито (PR #123, 880f497) |
| `claude/privacy-settings` | главный агент (D63) | [docs/state/privacy-settings.md](docs/state/privacy-settings.md) | перенос `claude/dna-consent` (D65): конфиденциальность, ДНК-согласия, миграции 030–034; слито (PR #125, 1dd5d6a) |
| `claude/state-pr123` | главный агент (D63) | запись «слито» в `STATE.md` | слито (PR #124, 7c52569) |
| `claude/state-pr125` | главный агент (D63) | эта запись | запись «слито» (STATE, реестр миграций); коммит локальный, push и PR — владелец |
| `claude/dna-codex-transfer` | главный агент (D63) | [docs/state/dna-codex-transfer.md](docs/state/dna-codex-transfer.md) | перенос ДНК Codex (D69) на `main` 1dd5d6a; миграция 037 не применялась; проверено без БД, Контролёр — ПОДТВЕРЖДАЮ по чтению; push и PR — владелец |
| `claude/plan-usage` | главный агент (D63) | [docs/state/plan-usage.md](docs/state/plan-usage.md) | блок «Использование» на вкладке «Тариф и использование»; влито в `integration/2026-10-25`; открытый вопрос — считать ли файлы ДНК в блоке (`usage.js` не использует `generalDocumentSql`), решение владельца |
| `vscode/web-index-split` | исполнитель 1 — VS Code (D60) | карточка в папке исполнителя `C:\Users\saber\GAMLB-vscode` (в `main` не включена) | копии встроенного кода `apps/web/index.html` в новые файлы; принято главным агентом на базе 880f497 (Контролёр — ПОДТВЕРЖДАЮ по чтению), **в интеграцию 25.10.2026 не включено**: PR #125 добавил строку в `index.html` (`joinRequests`, около строки 3960), поэтому закреплённый хеш и срезы `main.js`, `profile-dropdown.js` устарели (3 теста падали); нужно пересоздать копии от текущего `main` |
| `claude/<задача>` | главный агент сам (D60) | будет создана | древо: кольца в цепочках браков («План древа» 1.1–1.3); ждёт слияния правил и пересказа |
| `codex/<задача>` | исполнитель 2 — Codex (D60) | будет создана | поиск: содержание задачи и место рабочей папки (D60) назовёт владелец |

## Ветки вне `main`, о которых нужно помнить

- `claude/admin-ui-picture`: на GitHub f4dc625; локально ещё 8dbf1b6 и 27da6ff (`.gitignore`, STATE),
  push не выполнялся. В ней D52, D53 и D58 означают другие решения, чем D52 и D53 в `main`;
  её работа вошла в ветку PR #121, номера согласованы владельцем (D63, вариант Б).
- `claude/dna-consent`: миграции 030–034 (применены на `gamlb_test`), отслеживает `geoip/`. Перенесена без `geoip/`
  в `claude/privacy-settings` (D65); ветку не удалять без слова владельца. Карточка — [docs/state/dna-consent.md](docs/state/dna-consent.md).
- `codex/forum-historical-catalog` (D45) — не трогать.
- Остальные ветки и папки по слову владельца — `docs/history/STATE-until-2026-10-23.md`,
  раздел «Ветки и папки, по которым нужно слово владельца».

## Блокировки

- Checksum 019–021 и `person_notes`: не нормализовать SQL, не переписывать checksum,
  не пересобирать api и не запускать test-refresh ради устранения ошибки (AGENTS §7).
- Применение миграций к любой базе — бэкап с «ИТОГ OK», отдельный шаг, отдельное «да» владельца.
  Записи о 022–029 на боевой расходятся — см. `docs/migrations-registry.md`.
- Список разрешённых IP и страна на боевом — только после проверки цепочки прокси (WORK_PLAN 1.7).
- Защита `main` средствами GitHub не подтверждена (403, 15.10.2026).
- Старые команды восстановления в ops и force-baseline не исполнять; исправление
  скриптов/операций с БД — отдельные задачи, не ослабление запретов документов.
- Backups и файл тестовых учётных записей не удалять ради чистоты; .gitignore
  требует отдельного согласованного изменения и проверки, что секреты не отслеживаются.
- archive/work-2026-09-30 содержит отличающийся код; не удалять по названию «архив».
  Файлы вне git (`backups/`, `test-accounts.local.txt`, `.gitattributes`, `geoip/`, `photo-recovery/`,
  `import-cleanup-otchet-10.10.2026.txt`) не удалять, `git add .` не делать.
- Слипшийся путь в `test:host` снят: исправлен PR #119, с 23.10 `test:host` идёт по шаблонам.

## Реестры

- Номера миграций — `docs/migrations-registry.md` (следующий свободный: 038; 037 выдан ветке `claude/dna-codex-transfer`).
- Решения — `DECISIONS.md` (следующий свободный: D70; D65 — перенос `dna-consent` (ветка `claude/privacy-settings`, слито PR #125), D66–D68 — правила совместной работы (в `main`), D69 — область Codex «ДНК»; D52, D53, D59, D60 есть и у `main`, и у ветки — помета в ID, D63).

## История

- `docs/history/STATE-until-2026-10-23.md` — STATE.md редакции 22.10.2026 (записи до main 95b4735 и ветки PR #119).
- `docs/history/STATE-until-2026-10-17.md` — STATE.md редакции 17.10.2026.
- `docs/history/README.md` — перечень исторических файлов.
