# GAMLB — отчёт о судьбе документов (D87, 31.10.2026)

Ветка `claude/new-rules-2` от `main` be38d3d. Решение владельца: «новые правила, старые удаляем»,
затем утверждённый пересказ. Данные, код и базы не затрагивались.

## 1. Заменены целиком (тексты владельца)

| Файл | Строк было → стало | Источник нового текста |
|---|---|---|
| `AGENTS.md` | 145 → 142 | файл владельца `1_gamlb.md` |
| `DECISIONS.md` | 140 → 61 | файл владельца `2.md` |
| `AUDIT.md` | 22 → 37 | файл владельца `7.md` |
| `docs/TECHNICAL_STANDARDS.md` | 141 → 76 | файл владельца `5_gamlb.md` |

Старые редакции остаются в истории git (коммиты до этой ветки).

## 2. Фактические исправления в присланных текстах (не меняют политику)

| Файл | Было в присланном тексте | Стало | Основание |
|---|---|---|---|
| `AGENTS.md` §6.2 | `apps/api/migrations/` | `apps/api/data/migrations/` | каталог существует только по этому пути; исправление утверждено владельцем раньше (PR #145) |
| `AGENTS.md` §6.2 | `is_deleted = true` | поле `deleted_at` | в `apps/api` нет `is_deleted`, везде `deleted_at`; утверждено владельцем раньше (PR #144) |
| `docs/TECHNICAL_STANDARDS.md` §6 | сверка `HEAD` с `origin/main` | сверка локального `main` с `origin/main` и проверка кода выхода `git fetch` | рабочая ветка всегда отличается от `main`; §3а AGENTS говорит о ветке `main` |
| `DECISIONS.md` D82 | «подготовлена к слиянию» | «слито в main (PR #141)» | слияние `1ca6b3e` в истории git |
| `DECISIONS.md` D79 | значок 24 px | 24 px в PR #138, 20 px после PR #139 (D81) | PR #139 слит |
| `DECISIONS.md` D87 | «перенесены в архив» | «перенесены в `docs/archive/`» | уточнён путь |
| `DECISIONS.md` (конец) | — | примечание: D84 и D85 заняты в неслитой ветке `claude/wip-matching-events-30-10` | коллизия номеров |
| `AUDIT.md` | пути F01, F02 (`genealogy.js`), F13, F25 | `gedcom.js`; полный путь `sugiyamaLayout.ts`; `sources.js` и соседние схемы | сверка с `docs/audit/findings.csv` |
| `AUDIT.md` | нет ссылок на реестр | добавлены `docs/audit/findings.csv` и `docs/audit/AUDIT-2026-10-31.md` | реестр 47 находок не удаляется |
| `AUDIT.md` §3 | — | факт сверки 31.10.2026: контрольные суммы 019–021 совпадают (боевая, тестовая копия, git) | вывод команд владельца и запросов к `gamlb_test` |

## 3. Перенесены в `docs/archive/` (`git mv`, содержимое не менялось)

| Было | Стало | Строк | Причина |
|---|---|---|---|
| `docs/COORDINATION.md` | `docs/archive/COORDINATION.md` | 278 | утратил силу по D43; координация с внешними ассистентами закрыта (D84) |
| `MIGRATION_GUIDE.md` | `docs/archive/MIGRATION_GUIDE.md` | 72 | перенос документов 12.10, к БД не относится |
| `docs/REQUIREMENT_TRANSFER.md` | `docs/archive/REQUIREMENT_TRANSFER.md` | 59 | таблица переноса требований 12–13.10 в прежний `AGENTS.md` |

Исправлены живые ссылки на новые пути: `WORK_PLAN.md`, `docs/migrations-registry.md`, `docs/review/README.md`,
дополнен `docs/archive/README.md`. Историческое: `docs/state/*`, `docs/review/package-evidence/*` не менялись.

## 4. Оставлены без изменений (решение владельца не получено)

| Файл | Строк | Состояние |
|---|---|---|
| `STATE.md`, `WORK_PLAN.md`, `CLAUDE.md` | 107 / 231 / 16 | действующие (содержат устаревшие ссылки на `AGENTS §5а`, `§1а`, D59/D63/D64/D67–D69; не присланы) |
| `docs/BACKLOG_STAGES.md`, `docs/AUDIT_QUEUE.md`, `docs/TREE_REFERENCE_TASKS.md`, `docs/TREE_SPEC.md` | 60 / 56 / 131 / — | действующие справочники, на них ссылаются `WORK_PLAN.md` и `AUDIT.md` |
| `docs/review/` (README и `package-evidence/`) | 13 + манифесты | свидетельства прошлого пакета, кандидат на архив |
| `docs/state/*.md` | карточки задач | закрытые карточки; история (решение владельца) |
| `docs/myheritage/*.md` | 4 файла | справочные материалы по образцу древа |
| `docs/audit/REPORT.md`, `AUDIT-2026-10-31.md`, `findings.csv` | 676 / 108 | отчёты аудита |

## 5. Известные расхождения нового реестра с кодом (для решения владельца)

- D84 и D85 (этот реестр) и D84/D85 в ветке `claude/wip-matching-events-30-10` — разные решения, коллизия при слиянии.
- Из реестра убраны D33–D35, D38, D39, D41, D42, D62–D64, D67–D69, D71–D73, D75, D80 и раздел «Не решено — не додумывать»
  (линии от супругов к кольцу, рамки пола, роли moderator/support/content, просмотр чужих деревьев администратором).
  Ссылки на них остались в `docker-compose.yml:49`, `apps/api/src/account.js:146`, `apps/api/tests/dna-*.test.mjs`,
  `STATE.md`, `WORK_PLAN.md`, `docs/state/*`.
- В `STATE.md`, `CLAUDE.md`, `docs/migrations-registry.md`, `apps/api/MIGRATIONS.md`, `docs/state/README.md`
  остаются ссылки на `AGENTS §5а` (разделе нет и в новом тексте).
- Правила Контролёра (`docs/TECHNICAL_STANDARDS.md` §4) нарушаются существующим кодом: `console.log` в рабочем коде
  `src` (5 мест) и в скриптах `apps/*/scripts` (около 359); пустых обработчиков `.catch(() => null)` порядка 35 в рабочем коде.
- Требование «`build:web` без предупреждений» (§5) не выполняется: сборка даёт 2 предупреждения о размере чанков.
- Требование D89 (боевой сервер на хеше `main`) сейчас не выполнено: последняя записанная выкладка `b0f132a` (28.10),
  в `main` позже слиты PR #138–#146.
