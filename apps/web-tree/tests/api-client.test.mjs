// Защита двух правил экрана древа, которые легко потерять при правке.
//
//   1. Изменяющие запросы обязаны нести заголовок X-CSRF-Token. Без него
//      сервер отвечает 403, то есть «добавить персону» физически не работает.
//      Ошибка тихая: чтение продолжает работать, ломается только запись.
//   2. Запрос без действующей сессии уводит на форму входа. Гостевого
//      доступа в проекте нет (решение владельца 13.09.2026).
//
// Тест читает исходный текст: TypeScript без сборки в node не исполняется,
// а ставить ради двух проверок отдельный прогон незачем. Тот же приём, что
// в thumbnail.test.mjs и mount-auth.test.mjs.
//
// Запуск: node --test apps/web-tree/tests/api-client.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const client = read('../src/shared/api/client.ts');
const csrf = read('../src/shared/api/csrf.ts');
const session = read('../src/shared/api/session.ts');
const entry = read('../src/main.tsx');

test('клиент шлёт заголовок CSRF для изменяющих запросов', () => {
  assert.match(client, /X-CSRF-Token/, 'в client.ts нет заголовка X-CSRF-Token');
  assert.match(client, /ensureCsrfToken/, 'client.ts не запрашивает токен');
  assert.match(
    client,
    /SAFE_METHODS[^\n]*'GET'/,
    'безопасным считается не только GET — тогда токен уйдёт не везде, где нужно'
  );
});

test('токен берётся из куки gamlb_csrf и обновляется при отказе', () => {
  assert.match(csrf, /gamlb_csrf/, 'имя куки не совпадает с тем, что ставит сервер');
  assert.match(csrf, /\/api\/csrf-token/, 'нет запроса за новым токеном');
  for (const code of ['CSRF_TOKEN_MISSING', 'CSRF_TOKEN_MISMATCH', 'CSRF_TOKEN_INVALID']) {
    assert.ok(csrf.includes(code), `не распознаётся код отказа ${code}`);
  }
  assert.match(client, /isCsrfRejection/, 'client.ts не повторяет запрос с новым токеном');
});

test('без сессии экран уводит на форму входа', () => {
  assert.match(session, /window\.location\.replace\('\/'\)/, 'нет перехода на форму входа');
  assert.match(session, /401|403/, 'коды отказа не распознаются');
  assert.match(entry, /goToLogin/, 'точка входа не обрабатывает отсутствие сессии');
});

test('дерево выбирается из адреса или из собственных деревьев', () => {
  assert.match(session, /\/auth\/me/, 'сессия не проверяется');
  assert.match(session, /'\/trees'/, 'список деревьев не запрашивается');
  assert.match(session, /'owner'/, 'собственное дерево не имеет приоритета при выборе');
});

// Главное лицо, назначенное владельцем, доходит от `GET /api/trees` до холста,
// как в виджете на главной (`homeTree.rootPersonId = tree.root_person_id`).
// Без этой цепочки экран всегда брал первого внесённого человека.
test('главное лицо дерева передаётся от сервера до холста', () => {
  assert.match(session, /rootPersonId: tree\.root_person_id \?\? null/, 'session.ts не читает root_person_id');
  const canvas = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
  assert.match(canvas, /anchorId: rootPersonId/, 'холст не передаёт главное лицо в useFamilyTree');
  const hook = read('../src/widgets/tree-canvas/model/useFamilyTree.ts');
  assert.match(hook, /anchorPersonId\(people, anchorId\)/, 'назначенный корень не сверяется с людьми');
});

test('в коде нет any и подавления проверок типов', () => {
  for (const [name, source] of [
    ['client.ts', client],
    ['csrf.ts', csrf],
    ['session.ts', session],
    ['main.tsx', entry]
  ]) {
    assert.ok(!/@ts-ignore|@ts-expect-error/.test(source), `${name}: подавление проверок типов`);
    assert.ok(!/[^\w]any[^\w]/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), `${name}: тип any`);
  }
});

// ── Сборка и отдача (2Б.3) ────────────────────────────────────────────────
// Пакет долго лежал мёртвым грузом: он не входил в рабочие области, был
// отсечён от контекста Docker и не собирался ни в один образ. Легко вернуть
// это состояние одной строкой, поэтому связка проверяется тестом.

const dockerignore = read('../../../.dockerignore');
const webDockerfile = read('../../web/Dockerfile');
const nginxConf = read('../../web/nginx.conf');
const rootPackage = JSON.parse(read('../../../package.json'));
const viteConfig = read('../vite.config.ts');

test('пакет входит в рабочие области и не отсечён от сборки', () => {
  assert.ok(
    rootPackage.workspaces.includes('apps/web-tree'),
    'apps/web-tree нет в workspaces — npm ci не поставит зависимости'
  );
  assert.ok(
    !/^apps\/web-tree\s*$/m.test(dockerignore),
    'apps/web-tree отсечён .dockerignore — в образ он не попадёт'
  );
});

test('образ web собирает древо и кладёт его в /tree', () => {
  assert.match(webDockerfile, /AS build-tree/, 'нет этапа сборки древа');
  assert.match(
    webDockerfile,
    /COPY --from=build-tree [^\n]*\/usr\/share\/nginx\/html\/tree/,
    'собранное древо не копируется в каталог nginx'
  );
});

test('nginx отдаёт /tree отдельной точкой входа', () => {
  assert.match(nginxConf, /location \^~ \/tree/, 'нет правила для /tree');
  assert.match(nginxConf, /try_files \$uri \$uri\/ \/tree\/index\.html/, '/tree/<id> не сводится к точке входа');
});

test('пути к файлам сборки начинаются с /tree/', () => {
  assert.match(viteConfig, /base: '\/tree\/'/, 'без base браузер будет искать скрипты в корне сайта');
});

// ── Сопоставление рёбер с портами (шаг 3) ─────────────────────────────────
// Порт выбирается по координатам, и ошибиться здесь легко: линия просто
// обойдёт кольцо союза с другой стороны и перечеркнёт соседние карточки.
// Тест читает исходник холста и рёбер: React-компоненты без браузера
// не выполняются, а связка портов должна быть зафиксирована.

const canvasSource = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
const edgesSource = read('../src/widgets/tree-canvas/ui/edges.tsx');
const personNodeSource = read('../src/entities/person/ui/PersonNode.tsx');
const unionNodeSource = read('../src/entities/family-graph/ui/UnionNode.tsx');

test('порты карточки и союза названы так, как их ищет холст', () => {
  assert.match(personNodeSource, /id="parent-in"[^]*type="target"|type="target"[^]*id="parent-in"/);
  for (const port of ['marriage-left', 'marriage-right']) {
    assert.ok(personNodeSource.includes(`id="${port}"`), `в карточке нет порта ${port}`);
  }
  for (const port of ['partner-left', 'partner-right', 'children-out']) {
    assert.ok(unionNodeSource.includes(`id="${port}"`), `в узле союза нет порта ${port}`);
  }
});

test('партнёрское ребро выбирает сторону союза по координате X', () => {
  // Линии браков возвращены вечером 10.10 («нет пунктиров к бывшим женам
  // и прямой к настоящей») после утреннего «убери совсем».
  assert.match(
    canvasSource,
    /personX <= unionX \? 'partner-left' : 'partner-right'/,
    'сторона подключения должна зависеть от положения человека относительно союза'
  );
  assert.match(
    canvasSource,
    /personX <= unionX \? 'marriage-right' : 'marriage-left'/,
    'линия брака должна выходить в сторону кольца, а не вниз'
  );
});

test('детское ребро идёт из союза в верхний порт ребёнка', () => {
  assert.match(canvasSource, /sourceHandle: 'children-out'/);
  assert.match(canvasSource, /targetHandle: 'parent-in'/);
});

test('линии строятся своим путём, а не кривой Безье из библиотеки', () => {
  // Сама геометрия с 25.09 живёт в `model/edgePaths.ts` — в `ui/edges.tsx`
  // остались только компоненты. Вынесена она затем, чтобы тест геометрии мог
  // импортировать её напрямую, без компиляции JSX на лету.
  const pathsSource = read('../src/widgets/tree-canvas/model/edgePaths.ts');
  assert.ok(!/bezier/i.test(edgesSource), 'кривых Безье в рёбрах быть не должно');
  assert.ok(!/bezier/i.test(pathsSource), 'кривых Безье в геометрии быть не должно');
  assert.match(pathsSource, /export function roundedPolyline\(/, 'путь должен собираться своей функцией');
  assert.match(edgesSource, /childEdgePath\(/, 'ребро к ребёнку должно брать путь из геометрии');
  assert.match(canvasSource, /edgeTypes=\{EDGE_TYPES\}/, 'холст должен использовать свои типы рёбер');
});

// ── Рама страницы (шаг 4) ─────────────────────────────────────────────────
// Экран древа — страница сайта, а не отдельное приложение: сверху общая
// шапка, снизу подвал с правовыми ссылками. Шапка не переписывается заново,
// а монтируется из общего файла: четвёртая копия меню разошлась бы с
// остальными при первой правке.

const treeIndexHtml = read('../index.html');
const appSource = read('../src/app/App.tsx');
const headerSource = read('../src/shared/ui/SiteHeader.tsx');

test('страница древа подключает общие файлы шапки и меню', () => {
  assert.match(treeIndexHtml, /\/assets\/header\.css/, 'нет общих величин шапки');
  assert.match(treeIndexHtml, /\/menu\.js/, 'нет общего состава меню');
  assert.match(treeIndexHtml, /\/header\.js/, 'нет общей шапки');
});

test('шапка берётся из общего файла, а не пишется заново', () => {
  assert.match(headerSource, /window\.GAMLB_HEADER/, 'шапка должна монтироваться общим скриптом');
  assert.ok(!/<nav|<header/i.test(headerSource), 'разметка меню не должна дублироваться здесь');
});

const toolbarSource = read('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx');

test('на странице есть шапка, панель инструментов и подвал', () => {
  assert.match(appSource, /<SiteHeader/, 'нет шапки');
  assert.match(appSource, /<SiteFooter/, 'нет подвала');
  assert.match(appSource, /<TreeToolbar/, 'нет панели инструментов');
  // С 09.10 надписи панели — из словаря (пакет 2), а не русским текстом.
  assert.match(toolbarSource, /t\('canvas\.peopleCount'\)/, 'нет счётчика людей в панели');
  assert.match(toolbarSource, /t\('toolbar\.visibilityTitle'\)/, 'нет ползунка в панели видимости');
  // Строку «Сейчас на экране N из M» владелец попросил убрать 03.10.
  assert.doesNotMatch(toolbarSource, /Сейчас на экране/, 'счётчик людей на экране убран');
  assert.match(toolbarSource, /<PersonSearch/, 'нет поиска в панели');
  assert.match(toolbarSource, /role === 'owner'/, 'доступы должны быть только у владельца');
});

// ── Фотографии на холсте (2Б) ─────────────────────────────────────────────
// Карточка показывает фотографию размером 60 px. Маршрут «…/file» отдаёт
// исходный файл целиком: на дереве в тысячи человек это десятки мегабайт
// впустую. Виджет на главной берёт «…/thumbnail» по той же причине.

test('карточка на холсте берёт миниатюру, а не исходный файл', () => {
  const node = read('../src/entities/person/ui/PersonNode.tsx');
  assert.match(node, /documentThumbnailUrl\(/, 'карточка должна брать миниатюру');
  assert.ok(!/documentFileUrl\(/.test(node), 'исходный файл в карточке не нужен');
});

test('ссылка на миниатюру проверяет идентификаторы', () => {
  const safe = read('../src/shared/lib/safe.ts');
  assert.match(
    safe,
    /export function documentThumbnailUrl[\s\S]{0,200}isUuid\(treeId\)[\s\S]{0,80}isUuid\(documentId\)/,
    'в путь запроса должны уходить только UUID'
  );
});
