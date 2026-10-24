# GAMLB — состояние: оглавление

Обновлено 24.10.2026. С этой даты `STATE.md` — короткое оглавление; его ведёт главный агент
(AGENTS §5а, D59). Карточки задач — `docs/state/<ветка без claude/>.md`. Прежний `STATE.md`
(редакция 22.10.2026, 251 строка) дословно, побайтно лежит в `docs/history/STATE-until-2026-10-23.md`:
там живые пункты, «Позже», блокировки, нерешённое 12.10 и порядок выкладки — они не отменены.

## Сейчас

- **GitHub `main`:** 65e6bfb — PR [#121](https://github.com/paygenma-lgtm/GAMLB-MASTER/pull/121) слит владельцем
  24.10.2026 08:25 UTC (голова 2d8b423). Основание: `gh pr view 121`, `git ls-remote origin refs/heads/main`, 24.10.2026.
  Статус «слито», не «выложено»: выкладки на боевой не было (по записям сессии; сервер не проверялся).
- **Главный агент:** с 24.10.2026 — эта сессия (D63; ветки `claude/admin-search-years-b167ba`, затем `claude/rules-d64`).
  Прежде — сессия ветки `claude/parallel-agents` (история). VS Code и Codex проверяют свою работу проверяющими агентами сами (D64).
- **Ветка `claude/rules-d64`** от 65e6bfb: правка AGENTS §5а и `docs/state/README.md` по D64 (коммит b4a0106, 08:27:31 UTC,
  ушёл в ветку PR #121 после слияния 08:25:02 UTC и в `main` не попал; перенесён cherry-pick, 742fceb) и эта запись STATE.
  Карточка — [docs/state/rules-d64.md](docs/state/rules-d64.md). Push и PR — владелец.
  История: PR #122 слит 24.10.2026 08:37 UTC (аккаунт paygenma-lgtm), `main` = 0372f92 (`gh pr view 122`, `git fetch origin`, 24.10.2026).
- **Ветка `claude/privacy-settings`** от 0372f92: перенос `claude/dna-consent` одним коммитом (D65). Карточка —
  [docs/state/privacy-settings.md](docs/state/privacy-settings.md).
- **Один следующий шаг:** владелец делает push и PR ветки `claude/privacy-settings`; выкладка PR #121 на боевой — отдельным
  решением (бэкап → 035 и 036 → пересборка, D12).

## Задачи (карточки)

| Ветка | Роль | Карточка | Статус |
|---|---|---|---|
| `claude/parallel-agents` | главный агент до 24.10.2026 | [docs/state/parallel-agents.md](docs/state/parallel-agents.md) | слито (PR #120), история |
| `claude/admin-search-years-b167ba` | главный агент (D63) | [docs/state/admin-search-years-b167ba.md](docs/state/admin-search-years-b167ba.md) | слито (PR #121, 65e6bfb); на 8081 — сборка из 53cc7d9 (до слияния `main`), 035 и 036 применены на `gamlb_test`; на боевой не выложено |
| `claude/rules-d64` | главный агент (D63) | [docs/state/rules-d64.md](docs/state/rules-d64.md) | слито (PR #122, 0372f92) |
| `claude/privacy-settings` | главный агент (D63) | [docs/state/privacy-settings.md](docs/state/privacy-settings.md) | перенос `claude/dna-consent` (D65): конфиденциальность, ДНК-согласия, миграции 030–034; коммит локальный, push и PR — владелец |
| `vscode/<задача>` | исполнитель 1 — VS Code (D60) | будет создана | главная страница: перенос из `apps/web/index.html`; ждёт слияния правил, решения владельца о месте рабочей папки (D60) и пересказа |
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

- Номера миграций — `docs/migrations-registry.md` (следующий свободный: 037).
- Решения — `DECISIONS.md` (следующий свободный: D66; D52, D53, D59, D60 есть и у `main`, и у ветки — помета в ID, D63).

## История

- `docs/history/STATE-until-2026-10-23.md` — STATE.md редакции 22.10.2026 (записи до main 95b4735 и ветки PR #119).
- `docs/history/STATE-until-2026-10-17.md` — STATE.md редакции 17.10.2026.
- `docs/history/README.md` — перечень исторических файлов.
