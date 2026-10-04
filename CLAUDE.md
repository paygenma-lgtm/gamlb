# GAMLB — прочитать и выполнять в первую очередь

**Главное правило (владелец, 02.10.2026): данные пользователей не затрагиваются, не удаляются и не изменяются — ни при каких доработках, обновлениях и исправлениях. Подробно — `CLAUDE_CODE_RULES.md`, раздел 0.**

@CLAUDE_CODE_RULES.md
@AGENTS.md
@GAMLB-plan-rabot-bezopasnost-2026-10-01.md
@GAMLB-sostoyanie.md

## Начало сессии

1. Сессия — из `C:\GAMLB\GAMLB-master` (из `C:\GAMLB` этот файл не загружается). Если файлы выше не видны в контексте — прочитать их вручную **до первого ответа** (решение владельца 04.10).
2. `git fetch --all` и `git pull`, сообщить владельцу, что пришло с другой машины; проверить `git branch -r --no-merged origin/main`.
3. Отвечать по-русски. Владелец — «Геннадий», Claude — «Клод». Правила перечитывать каждые 45 минут и в каждом новом чате (раздел 44).
5. Команды владельцу — только для PowerShell 5.1, с подписью: где выполнять, что делает, что меняет (раздел 45). Слияние в `main` делает только владелец, сам, в PowerShell, после всех проверок; Claude даёт отчёт о проверках и команду.
4. Каждое действие (код, коммит, push, слияние, база, выкладка) — только после отдельного «да» владельца (раздел 41).
6. **Работа по древу — только по разделу 46 правил** (решение владельца 04.10, после разбора ошибок `docs/GAMLB-razbor-oshibok-2026-10-04.md`): ссылка на образец `docs/GAMLB-myheritage-drevo.md`, тест на сценарии владельца, проверка по всем путям с таблицей и снимками до показа.

## Команды (PowerShell, из `C:\GAMLB\GAMLB-master`)

- Все тесты без базы: `npm run test:host`. Список файлов в `package.json` перечислен вручную — новый тест дописывать туда же.
- Один тест: `node --test apps/web-tree/tests/tree-search.test.mjs` (тесты web-tree импортируют `.ts` напрямую, сборка не нужна).
- Тесты с базой (домашняя копия): `npm run test:up`, затем `npm run test:copy` — только по «да», пишет в `gamlb_test`.
- Сайт: `npm run build:web`. Древо — на домашнем ПК нет `.cmd`-обёрток, поэтому напрямую: `cd C:\GAMLB\GAMLB-master\apps\web-tree; node node_modules\typescript\bin\tsc --noEmit; node node_modules\vite\bin\vite.js build`.
- Домашняя копия: `docker compose -f docker-compose.test.yml up -d --build web` → http://localhost:8081 (`/tree/` — древо, `/app.html` — кабинет).
- `core.autocrlf=input` (с 04.10 и на домашнем ПК); при сомнении перед коммитом сверять `git diff --stat` с `git diff --stat --ignore-cr-at-eol`.

## Архитектура

Состав, сборка и модель БД — `AGENTS.md`, 14.1–14.2.

- Состояние экрана древа — `apps/web-tree/src/shared/model/treeStore.ts` (zustand); какие люди на экране — `widgets/tree-canvas/model/visibility.ts`.

## Выкладка

Только по `AGENTS.md`, разделы 11 и 14.3. Claude не пушит `main` и не имеет доступа к серверу: даёт команды, **каждая подписана** **[PowerShell, ПК]** или **[SSH, сервер]**; путь на сервере — только `/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master`.

Перед выкладкой: `test:host` + `test:copy` + домашняя копия, затем бэкап `/usr/local/bin/gamlb-backup.sh` (итог — в `/var/log/gamlb-backup.log`), затем `git pull && docker compose build <web|api> && docker compose up -d <web|api>` и `docker compose logs --tail=30 <сервис>`. Запрещено: `down -v` / `--volumes`, `volume rm` / `prune` (раздел 11.1).
