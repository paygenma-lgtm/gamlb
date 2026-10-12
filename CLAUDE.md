# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Редакция 12.10.2026.**

# GAMLB — прочитать и выполнять в первую очередь

**Главное правило (владелец, 02.10.2026): данные пользователей не затрагиваются, не удаляются и не изменяются — ни при каких доработках, обновлениях и исправлениях. Подробно — `CLAUDE_CODE_RULES_12.10.2026.md`, раздел 0.**

@CLAUDE_CODE_RULES_12.10.2026.md
@AGENTS.md
@GAMLB-plan-rabot_12.10.2026.md
@GAMLB-zhestkij-plan_12.10.2026.md
@GAMLB-sostoyanie_12.10.2026.md

## Начало сессии

1. Сессия — из `C:\GAMLB\GAMLB-master` (из `C:\GAMLB` этот файл не загружается). Если файлы выше не видны в контексте — прочитать их вручную **до первого ответа** (решение владельца 04.10).
2. Состояние репозитория смотреть без изменений: `git status`, `git branch -a`, `git log`. `git fetch` и `git pull` — только по команде владельца (свод правил, п. 16).
3. Документы с датой в имени (раздел 50 правил): при переименовании — поправить строки @… выше тем же коммитом, иначе новая сессия правил не увидит.
3а. **Команда агентов — обязательно, свод правил п. 26 (решение владельца 12.10.2026).** После чтения правил в первом ответе объявить (если нужно предупреждение о новом чате по п. 7 — оно первое, объявление второй строкой), что команда подключена: Аналитик соседей и Расчётчик (до кода), Контролёр (после кода), Страж владельца (команды владельцу и выкладка); определения — `.claude/agents/`. С каждой задачей запускать их по порядку п. 26; их отчёты и вердикты идут владельцу целиком. Работа без команды и без вердикта Контролёра не считается готовой.
4. Отвечать по-русски. Владелец — «Геннадий», Claude — «Клод». Правила читать при старте и при смене задачи (свод правил, п. 25); если сессия длинная — первой строкой предупредить о новом чате (п. 7).
5. Менять что-либо — только после «да» владельца на пересказ, всегда, без исключений (свод правил, п. 5). Слияние в `main` — сам владелец; выкладка и база (в том числе тестовая) — отдельное «да».
6. Команды владельцу — только для PowerShell 5.1, с подписью: где выполнять, что делает, что меняет (раздел 45). Слияние в `main` делает только владелец, сам, в PowerShell, после всех проверок; Claude даёт отчёт о проверках и команду.
7. **Работа по древу — только по разделу 46 правил** (решение владельца 04.10, после разбора ошибок `docs/GAMLB-razbor-oshibok_10.10.2026.md`): ссылка на образец `docs/GAMLB-myheritage-drevo_10.10.2026.md`, тест на сценарии владельца, проверка по всем путям с таблицей и снимками до показа.

## Команды (PowerShell, из `C:\GAMLB\GAMLB-master`)

- Все тесты без базы: `npm run test:host`. Список файлов в `package.json` перечислен вручную — новый тест дописывать туда же.
- Один тест: `node --test apps/web-tree/tests/tree-search.test.mjs` (тесты web-tree импортируют `.ts` напрямую, сборка не нужна).
- Тесты с базой (домашняя копия): `npm run test:up`, затем `npm run test:copy` — только по «да», пишет в `gamlb_test`. Список `test:copy` в `package.json` тоже ручной: новый `apps/api/scripts/test-*.mjs` дописывать в эту строку.
- CI (`.github/workflows/ci.yml`, push в `main` и `feat/**`, PR в `main`) запускает только `test:host` и `build:web`. `typecheck:tree`, `build:tree` и `test:copy` в CI нет — зелёный CI не значит, что древо собирается; проверять локально.
- Сайт: `npm run build:web`. Древо — на домашнем ПК нет `.cmd`-обёрток, поэтому напрямую: `cd C:\GAMLB\GAMLB-master\apps\web-tree; node node_modules\typescript\bin\tsc --noEmit; node node_modules\vite\bin\vite.js build`.
- Домашняя копия: `docker compose -f docker-compose.test.yml up -d --build web` → http://localhost:8081 (`/tree/` — древо, `/app.html` — кабинет).
- `core.autocrlf=input` (с 04.10 и на домашнем ПК); при сомнении перед коммитом сверять `git diff --stat` с `git diff --stat --ignore-cr-at-eol`.

## Архитектура

Состав, сборка и модель БД — `AGENTS.md`, 14.1–14.2.

- `apps/api` (Express, ESM): все роутеры под `/api` смонтированы с `requireUser` в `server.js` (закреплено тестом `mount-auth`). Новый маршрут, который трогает людей, проверяет древо (`assertTree` модуля) и персоны (`assertPersonsInTree` / `assertEventInTree` из `treeScope.js`). Каждая выборка `persons` / `relationships` фильтрует `deleted_at is null`. Что показывать о живых и скрытых — только через `privacy.js` (`notLivingSql`, `isLiving`, `maskPerson`, `PRIVACY_PRIVATE`).
- `apps/web` — старый экран на JSX, без TypeScript; `header.js`, `csrf.js`, `session-guard.js` подключены вне сборки.
- `apps/web-tree` — TypeScript strict, отдаётся по `/tree` из образа `web`. `/csrf.js` там не подключён: CSRF-токен ставят клиенты `shared/api/client.ts` (`apiUpload` для файлов). Строки — через словари `src/shared/i18n/` (тест `i18n.test.mjs` роняет прогон при пропуске перевода).
- Состояние экрана древа — `apps/web-tree/src/shared/model/treeStore.ts` (zustand); какие люди на экране — `widgets/tree-canvas/model/visibility.ts`.

## Выкладка

Только по `AGENTS.md`, разделы 11 и 14.3. Claude не пушит `main` и не имеет доступа к серверу: даёт команды, **каждая подписана** **[PowerShell, ПК]** или **[SSH, сервер]**; путь на сервере — только `/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master`.

Перед выкладкой: `test:host` + `test:copy` + домашняя копия, затем бэкап `/usr/local/bin/gamlb-backup.sh` (итог — в `/var/log/gamlb-backup.log`), затем `git pull && docker compose build <web|api> && docker compose up -d <web|api>` и `docker compose logs --tail=30 <сервис>`. Запрещено: `down -v` / `--volumes`, `volume rm` / `prune` (раздел 11.1).
