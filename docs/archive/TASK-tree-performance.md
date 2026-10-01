# Задача: медленная загрузка дерева при 2700 персонах

Работаем в `C:\GAMLB\GAMLB-master`, ветка `perf/tree-5000` (создана от `main`, коммит `6a5bbd6`).

Соблюдай `CLAUDE_CODE_RULES.md` и `AGENTS.md` — оба лежат в репозитории.

## Контекст

Дерево рисует пакет `apps/web-tree` (React 18 + reactflow 11 + zustand + react-query).
Проектный порог — 500 персон, но платный тариф допускает больше, и на 2700
интерфейс подвисает. Целевой размер — не 100 000 персон в одном дереве:
100 000 — это число пользователей, задача бэкенда.

Причины, найденные чтением кода (не измеренные профайлером):

1. `<ReactFlow>` не имел `onlyRenderVisibleElements` — все узлы монтировались в DOM.
2. `<MiniMap>` рисует отдельный прямоугольник на каждый узел и не подчиняется
   отсечению: на большом дереве дороже самого полотна.
3. В `useFamilyTree` массив `nodes` пересобирался целиком при каждом символе
   в поиске и каждом клике по карточке: reactflow сравнивает `data` по ссылке,
   поэтому перерисовывались все карточки, а не одна.

## Что уже сделано (в рабочем каталоге, не закоммичено)

`git diff --stat` показывает три изменённых файла:

- `apps/web-tree/src/widgets/tree-canvas/ui/TreeCanvas.tsx`
  — добавлен `onlyRenderVisibleElements`;
  — `<MiniMap>` рендерится только при `nodes.length <= 600` (константа `MINIMAP_NODE_LIMIT`).

- `apps/web-tree/src/widgets/tree-canvas/model/useFamilyTree.ts`
  — построение узлов разделено на два прохода: `positionedNodes` (только координаты,
    зависит от `layout`) и `nodes` (накладывает флаги `selected`/`dimmed`);
  — объекты узлов кешируются в `useRef<Map<string, Node>>`: если флаги и координаты
    не изменились, наружу отдаётся прежний объект;
  — поиск проходит через дебаунс 180 мс (`SEARCH_DEBOUNCE_MS`).

- `apps/web-tree/src/shared/model/treeStore.ts`
  — добавлены поля `genLimit`, `setGenLimit`, `display`, `setDisplay`, `forgetPerson`,
    `TreeState` экспортирован.

## Шаг 1 — доделать treeStore.ts (проект не компилируется)

`npm --prefix apps/web-tree run typecheck` выдаёт 2 ошибки в
`apps/web-tree/src/widgets/tree-toolbar/ui/TreeToolbar.tsx` (строки 240 и 276):
тулбар вызывает `setDisplay` с частью полей (`{ template }`,
`{ [key]: event.target.checked }`), а сигнатура требует целый `CardDisplaySettings`.

Нужно в `apps/web-tree/src/shared/model/treeStore.ts`:

сигнатуру в интерфейсе заменить на

```ts
  setDisplay: (patch: Partial<CardDisplaySettings>) => void;
```

реализацию — на слияние с текущим состоянием:

```ts
  setDisplay: (patch) =>
    set((state) => {
      const merged: CardDisplaySettings = { ...state.display, ...patch };
      saveDisplaySettings(browserStorage(), merged);
      return { display: merged };
    }),
```

`TreeToolbar.tsx` не трогать — он уже написан под такое поведение.

Проверка: `npm --prefix apps/web-tree run typecheck` без ошибок.

## Шаг 2 — тестовый стенд в Docker по локальному адресу

Docker установлен. В репозитории есть `docker-compose.test.yml` (проект `gamlb-test`,
порт `127.0.0.1:8081` у сервиса `web`, база `gamlb_test`). Сервиса для `web-tree` в нём нет,
и `apps/web-tree/Dockerfile` не существует.

Нужно:

1. Создать `apps/web-tree/Dockerfile` и `apps/web-tree/nginx.conf` по образцу
   `apps/web/Dockerfile` и `apps/web/nginx.conf`. Важное отличие: у `web-tree`
   собственный `package-lock.json`, он, судя по всему, вне корневых workspaces —
   проверь `package.json` в корне, прежде чем писать команду установки.
   `vite.config.ts` проксирует `/api` только в dev-режиме, поэтому в собранном
   виде проксировать `/api` на сервис `api:3000` должен nginx.
2. Добавить сервис `web-tree` в `docker-compose.test.yml` на свободный порт
   `127.0.0.1:8082`. Боевой `docker-compose.yml` не трогать.

Запуск после этого: `docker compose -f docker-compose.test.yml up -d --build web-tree`

## Шаг 3 — измерить

В `apps/api/scripts/benchmark-tree.mjs` лежит незакоммиченный скрипт — посмотри,
что он делает, возможно генератор тестовых персон уже написан. Если нет, нужен
способ получить в базе `gamlb_test` дерево на 2700 персон.

Замерить в браузере (DevTools → Performance) до и после правок:
время до первой отрисовки, длительность Long Tasks, число DOM-узлов
(`document.querySelectorAll('*').length`).

**Без этих цифр правки не считаются подтверждёнными** — причины найдены чтением
кода, а не измерением.

## Что НЕ делать

- Не переписывать `apps/web-tree/src/widgets/tree-canvas/model/layout.ts`.
  Там итеративная релаксация в `computeGenerations` с потолком `people.length + 2`
  — потенциально дорого, но замены алгоритма меняют расположение карточек при
  браках внутри линии предков. Отдельная задача, только после измерения.
- Не трогать `visibility.ts` и `PersonNode.tsx` по тем же причинам
  (в `PersonNode` фильтр `saturate-50` и `transition` — кандидаты на оптимизацию,
  но это видимое изменение интерфейса).
- Не переходить на Canvas/WebGL вместо reactflow.
- Не трогать боевой `docker-compose.yml`, `.env`, схему БД.

## Отдельно, к сведению (не задача)

В рабочем каталоге много незакоммиченных файлов: `visibility.ts`, `sugiyamaLayout.ts`,
`tree-toolbar/`, `delete-person/`, `tree-access/`, `family-graph/`, четыре файла тестов
в `apps/web-tree/tests/`, `benchmark-tree.mjs`. Их нет ни на GitHub, ни на сервере.
Стоит закоммитить до дальнейших правок — но только с разрешения владельца.
