// Вид экрана против образца — виджета на главной.
//
// Владелец 19.09 сказал: «Обрати внимание как сделана карточка персоны,
// смотри на детали: какой цвет внутри карточки и за ней». Разбор снимка по
// пикселям показал три расхождения, и все три чинились правкой одного
// значения. Значение, взятое с потолка, ломает вид молча — поэтому каждое
// из них здесь сверяется с тем местом `apps/web/index.html`, откуда оно
// списано. Если виджет поменяется, тест покажет, где новый экран отстал.
//
// Запуск: node --test apps/web-tree/tests/vid-obrazec.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const widget = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
const personNode = readFileSync(
  new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url),
  'utf8'
);
const treeCanvas = readFileSync(
  new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url),
  'utf8'
);
const layout = readFileSync(
  new URL('../src/widgets/tree-canvas/model/sugiyamaLayout.ts', import.meta.url),
  'utf8'
);

/** Тело правила CSS по имени селектора: `.ht-gap { … }`. */
function ruleBody(selector) {
  // Селектор должен начинать строку: иначе `.ht-person` поймал бы правило
  // печати `body.printing-tree .ht-person`, где нужных свойств нет.
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`^\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm');
  const match = widget.match(rule);
  assert.ok(match, `в виджете нет правила ${selector}`);
  return match[1];
}

/** Число из свойства CSS: `height: 44px` → 44. */
function pixels(body, property) {
  const match = body.match(new RegExp(`${property}:\\s*(-?\\d+(?:\\.\\d+)?)px`));
  assert.ok(match, `в правиле нет свойства ${property}`);
  return Number(match[1]);
}

test('шаг между поколениями равен просвету виджета', () => {
  // В виджете ряд поколения (`.ht-gen`) отделён от следующего пустым блоком
  // `.ht-gap` и собственным нижним отступом. В этот просвет и уложена шина
  // связей. Раскладка нового экрана обязана оставлять столько же: на прежних
  // 150px дерево растягивалось втрое против образца.
  const gap = pixels(ruleBody('.ht-gap'), 'height');
  const rowMargin = pixels(ruleBody('.ht-gen'), 'margin-bottom');

  const declared = layout.match(/export const LAYER_SPACING = (\d+);/);
  assert.ok(declared, 'в раскладке нет LAYER_SPACING');
  assert.equal(Number(declared[1]), gap + rowMargin);
});

test('заливка и рамка карточки — полупрозрачное белое, как в виджете', () => {
  // `.ht-person` залит `rgba(255,255,255,0.05)` поверх градиента холста, а не
  // сплошным цветом. Из-за этого карточка всегда ровно на одну ступень
  // светлее фона за собой, в любой точке экрана. Сплошная заливка в верхней
  // части холста оказывалась темнее фона — ровно то, что увидел владелец.
  const person = ruleBody('.ht-person');
  assert.match(person, /background:\s*rgba\(255,255,255,0\.05\)/);
  assert.match(person, /border:\s*1px solid rgba\(255,255,255,0\.12\)/);

  // Tailwind: `bg-white/5` — это те же 5%, `border-white/[0.12]` — те же 12%.
  assert.match(
    personNode,
    // С 10.10 контур — внутренняя тень 0.5 px того же цвета (замечание
    // владельца «слишком жирное»), заливка прежняя.
    /rounded-xl border-0 bg-white\/5 shadow-\[inset_0_0_0_0\.5px_rgba\(255,255,255,0\.12\)/,
    'заливка карточки снова сплошная'
  );
  assert.match(personNode, /border-white\/\[0\.12\]/);
});

test('фон холста — градиент секции древа с главной', () => {
  const section = ruleBody('.home-tree');
  const gradient = section.match(/background:\s*(linear-gradient\([^;]+\))/);
  assert.ok(gradient, 'в виджете нет градиента фона');
  assert.ok(
    treeCanvas.includes(gradient[1]),
    `фон холста не совпадает с виджетом: ожидался ${gradient[1]}`
  );
});

test('точечной сетки на холсте нет', () => {
  // В виджете фон ровный: срез снимка владельца от 19.09 дал одинаковый цвет
  // на всей длине. Сетка React Flow делала фон рябым и спорила с линиями.
  assert.doesNotMatch(treeCanvas, /<Background\b/);
});

test('у скрепки сворачивания есть перемычка и ножка', () => {
  // `.ht-collapse::before` — перемычка 7×2 между пилюлями, `::after` — ножка
  // 2×9 вниз, к карточке. Без них скрепка читается как две оторванные плашки.
  const bridge = ruleBody('.ht-collapse::before');
  const stem = ruleBody('.ht-collapse::after');
  assert.equal(pixels(bridge, 'width'), 7);
  assert.equal(pixels(bridge, 'height'), 2);
  assert.equal(pixels(stem, 'width'), 2);
  assert.equal(pixels(stem, 'height'), 9);

  // Решение владельца 04.10: перемычка остаётся, ножки к карточке больше
  // нет — пилюля стоит в ряду значков над карточкой (см. тест ниже).
  assert.match(personNode, /h-\[2px\] w-\[5px\]/, 'нет перемычки между пилюлями');
  assert.doesNotMatch(personNode, /h-\[16px\] w-\[2px\]/, 'ножки под пилюлями быть не должно');
  assert.doesNotMatch(personNode, /-top-\[22px\] right-\[10px\]/, 'пилюля больше не в правом углу');
});

test('цвет пилюль взят из виджета и не выдуман', () => {
  // Розовый у женщин — не самодеятельность: он стоит в самом виджете.
  const male = ruleBody('.ht-collapse.male span, .ht-collapse.male::before, .ht-collapse.male::after');
  const female = ruleBody(
    '.ht-collapse.female span, .ht-collapse.female::before, .ht-collapse.female::after'
  );
  assert.match(male, /#d9a441/);
  assert.match(female, /#e08bb4/);
  assert.match(personNode, /'#d9a441'/);
  assert.match(personNode, /'#e08bb4'/);
});

test('перемычка и ножка скрепки золотые у всех', () => {
  // Решение владельца 19.09: пилюли остаются по полу, а линии на экране —
  // все одного цвета. В виджете `::before` и `::after` красятся вместе с
  // пилюлями и у женщин розовые; здесь расхождение намеренное, поэтому оно
  // и закреплено тестом — иначе следующая сверка с образцом вернёт розовый.
  const lineColor = personNode.match(/const PILL_LINE_COLOR = '(#[0-9a-f]{6})';/);
  assert.ok(lineColor, 'цвет линий скрепки не вынесен в отдельное значение');
  assert.equal(lineColor[1], '#d9a441', 'линии скрепки должны быть золотыми');

  // По полу красятся ровно две плашки — сами пилюли. Перемычка и ножка
  // берут общий золотой: их тоже ровно две.
  // С 04.10 пилюли — только обводка (решение владельца): у прямоугольной
  // карточки две рамки, у круглой — контур дуг. Перемычка — общий золотой.
  const bySex = personNode.match(/borderColor: pillColor\(person, isLineRoot\)/g) ?? [];
  const arcBySex = personNode.match(/stroke=\{pillColor\(person, isLineRoot\)\}/g) ?? [];
  const byLine = personNode.match(/(background: PILL_LINE_COLOR|stroke=\{PILL_LINE_COLOR\})/g) ?? [];
  assert.equal(bySex.length, 2, 'по полу должны краситься только две пилюли');
  assert.equal(arcBySex.length, 1, 'у круглого шаблона пилюли — обводка по полу');
  assert.equal(byLine.length, 2, 'перемычка (у обоих видов) берёт общий цвет линий');
  assert.doesNotMatch(personNode, /background: pillColor\(person, isLineRoot\)/, 'пилюли без заливки');

  // Линии родословной того же цвета — на экране один золотой на все линии.
  // С 10.10 цвет сплошной, тот же #d9a441, что у ножек пилюль.
  assert.match(treeCanvas, /stroke: '#d9a441'/);
});

// ── Блок 0.3 очереди, остаток (24.09.2026) ─────────────────────────────────

const indexCss = readFileSync(new URL('../src/app/styles/index.css', import.meta.url), 'utf8');

test('фокус на выбранной карточке: остальное дерево приглушается и размывается', () => {
  // Раздел 5 ТЗ. Класс ставит карточка с открытым меню, правило висит на холсте.
  assert.match(personNode, /menuOpen \? 'is-card-focused'/);
  const others = indexCss.match(
    /\.react-flow:has\(\.is-card-focused\) \.react-flow__node:not\(:has\(\.is-card-focused\)\)\s*\{([^}]*)\}/
  );
  assert.ok(others, 'нет правила для карточек не в фокусе');
  assert.match(others[1], /opacity:\s*0\.\d+/);
  assert.match(others[1], /filter:\s*blur\(/);
  const edges = indexCss.match(/\.react-flow:has\(\.is-card-focused\) \.react-flow__edges\s*\{([^}]*)\}/);
  assert.ok(edges, 'нет правила для линий не в фокусе');
  assert.match(edges[1], /opacity:\s*0\.\d+/);
});

test('карандаш на карточке открывает редактор, а не панель (решение владельца 24.09)', () => {
  assert.match(treeCanvas, /onEdit:\s*openEditPerson/);
  assert.doesNotMatch(treeCanvas, /onEdit:\s*selectPerson/);
  // Подпись кнопки идёт из словаря: на экране она зависит от языка.
  assert.ok(personNode.includes("title={t('card.edit')}"), 'карандаш должен звать редактор');
});

// ── Пилюли и меню добавления родни (замечания владельца 24.09) ─────────────

const treeStore = readFileSync(new URL('../src/shared/model/treeStore.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');

test('пилюля выделяет человека, но меню добавления родни не открывает', () => {
  const applyPill = treeStore.match(/applyPill:[\s\S]*?\}\)\),/);
  assert.ok(applyPill, 'нет applyPill в хранилище');
  assert.match(applyPill[0], /selectedPersonId:\s*personId/);
  assert.match(applyPill[0], /ghostsOpen:\s*false/);
});

test('меню добавления закрывается пятью способами', () => {
  // Отмена или сохранение формы.
  assert.match(treeStore, /closeEditor:[^\n]*ghostsOpen:\s*false/);
  // Повторный «+» у выбранного (с 03.10, №14 — вместо повторного клика по
  // карточке) и клик по кольцу брака.
  assert.match(treeCanvas, /personId === selectedPersonId && ghostsOpen/);
  assert.match(treeCanvas, /node\.type === 'union'\)\s*\{\s*closeGhosts\(\)/);
  // Escape — сначала меню, потом выбор.
  assert.match(app, /if \(ghostsOpen && selectedPersonId\) closeGhosts\(\);/);
  // Кнопка «Закрыть ✕» — серая пилюля, как кнопки добавления и все кнопки
  // сайта (решение владельца 10.10.2026: без светлого фона).
  const closeAt = personNode.indexOf("aria-label={t('card.closeRelatives')}");
  assert.notEqual(closeAt, -1, 'нет кнопки закрытия меню');
  const before = personNode.slice(0, closeAt);
  assert.match(before.slice(-700), /bg-white\/\[\.06\]/);
});

test('панель персоны стоит под строкой инструментов, а не под шапкой сайта', () => {
  // Замечание владельца 20.09, повторено 24.09: панель живёт внутри области
  // холста (`<main class="relative">`) и на широком экране позиционируется
  // от неё, а не от высоты шапки сайта.
  const drawer = readFileSync(new URL('../src/widgets/person-drawer/ui/PersonDrawer.tsx', import.meta.url), 'utf8');
  assert.match(drawer, /md:absolute md:inset-y-0/);
  assert.doesNotMatch(drawer, /md:top-\[var\(--hdr-height/);
  const main = app.match(/<main id="tree-canvas"[\s\S]*?<\/main>/);
  assert.ok(main, 'нет <main id="tree-canvas">');
  assert.match(main[0], /<PersonDrawer/, 'панель должна быть внутри области холста');
});

// ── Панель человека и ширина карточек (замечания владельца 25.09) ──────────

const metrics = readFileSync(
  new URL('../src/entities/person/model/displaySettings.ts', import.meta.url),
  'utf8'
);

test('панель человека открывает шестерёнка, а не клик по карточке', () => {
  // На снимках владельца панель висела рядом с меню добавления родни и рядом
  // с формой правки: одиночный клик открывал всё разом. Двойной клик не годился
  // тоже — перед ним успевало мелькнуть меню, потому что браузер выдаёт его
  // как два одиночных. Поэтому у панели своя кнопка в углу карточки.
  assert.match(personNode, /onOpenCard\(person\.id\)/, 'нет кнопки открытия карточки');
  // С 04.10 шестерёнка — текстовый знак U+2699 U+FE0E (без цветного эмодзи).
  assert.match(personNode, /\{GEAR_GLYPH\}/, 'нет значка шестерёнки');
  assert.match(treeCanvas, /onOpenCard: openDrawer/);
  assert.doesNotMatch(treeCanvas, /onNodeDoubleClick/, 'двойного клика на карточке быть не должно');
  assert.match(app, /\{drawerOpen && selected \?/, 'панель рисуется только когда открыта');
});

test('панель и меню добавления родни не показываются вместе', () => {
  const openDrawer = treeStore.match(/openDrawer: \(id\) => set\(\{([^}]*)\}\)/);
  assert.ok(openDrawer, 'нет действия openDrawer');
  assert.match(openDrawer[1], /ghostsOpen: false/, 'двойной клик обязан гасить меню родни');
  assert.match(openDrawer[1], /drawerOpen: true/);

  const select = treeStore.match(/selectPerson: \(id, withMenu = false\) => set\(\{([^}]*)\}\)/);
  assert.ok(select, 'нет действия selectPerson');
  // Меню открывает только щелчок по самой карточке (замечание владельца
  // 03.10, №5): выбор из списка, схемы предков и панели его не открывает.
  // Клик открывает меню сразу — без ожидания второго нажатия (25.09).
  assert.match(select[1], /ghostsOpen: withMenu/);
  assert.match(select[1], /drawerOpen: false/, 'одиночный клик обязан убирать панель');
  // С 03.10 (№14) меню открывает «+» над карточкой, а не щелчок по ней.
  assert.match(treeCanvas, /selectPerson\(personId, true\)/, '«+» над карточкой открывает меню');
  assert.doesNotMatch(treeCanvas, /selectPerson\(node\.id, true\)/, 'щелчок по карточке меню не открывает');
  assert.doesNotMatch(app, /selectPerson\(personId, true\)/, 'выбор из списка меню не открывает');
});

test('меню родни закрывается формой, щелчком по линии и сдвигом холста (№5)', () => {
  // Замечание владельца 03.10: меню выбора родни не всегда закрывалось.
  const openAdd = treeStore.match(/openAddPerson: \([^)]*\) =>\s*set\(\{([^}]*)\}\)/);
  assert.ok(openAdd, 'нет действия openAddPerson');
  assert.match(openAdd[1], /ghostsOpen: false/, 'форма добавления закрывает меню');
  const openEdit = treeStore.match(/openEditPerson: \(id\) => set\(\{([^}]*)\}\)/);
  assert.ok(openEdit, 'нет действия openEditPerson');
  assert.match(openEdit[1], /ghostsOpen: false/, 'форма правки закрывает меню');
  assert.match(treeCanvas, /onEdgeClick=\{closeGhosts\}/, 'щелчок по линии закрывает меню');
  // Сдвиг рукой — есть событие; программный (камера к карточке) — без него
  // и меню не трогает, иначе оно гасло бы сразу после открытия.
  assert.match(treeCanvas, /onMoveStart=\{handleMoveStart\}/);
  assert.match(treeCanvas, /if \(event\) closeGhosts\(\)/);
});

test('Escape закрывает по одному: панель, меню, выбор', () => {
  assert.match(app, /if \(drawerOpen\) closeDrawer\(\);/);
  assert.match(app, /else if \(ghostsOpen && selectedPersonId\) closeGhosts\(\);/);
});

test('в карточку помещаются имя и дата', () => {
  // Места на карточке больше нет (решение владельца 10.10), даты — 11 px в два
  // ряда. Самая длинная запись из дерева — «BET 1955 AND 1959» с значком, около
  // 105 px; имя при нехватке ширины переносится (до трёх строк). Под текст
  // остаётся ширина минус отступы (24), фотография и просвет (8). Ширина 190
  // установлена замечанием владельца 11.10 («убрать лишнее место справа»).
  const declared = metrics.match(/compact: \{ width: (\d+),[\s\S]*?standard: \{ width: (\d+),/);
  assert.ok(declared, 'не удалось прочитать ширины шаблонов');
  const compactText = Number(declared[1]) - 24 - 46 - 8;
  const standardText = Number(declared[2]) - 24 - 36 - 8;
  assert.ok(compactText >= 105, `в компактной карточке под текст ${compactText} px — мало для даты`);
  assert.ok(standardText >= 105, `в обычной карточке под текст ${standardText} px — мало для даты`);
});

test('двойной клик открывает панель, но не приближает дерево', () => {
  // React Flow по умолчанию масштабирует холст двойным кликом, и дерево
  // прыгало ближе при каждом открытии карточки (замечание владельца 25.09).
  assert.match(treeCanvas, /zoomOnDoubleClick=\{false\}/);
});


// Решение владельца 04.10 (заменяет 20.09 и 25.09: карандаш и шестерёнка
// в нижних углах): все значки — над карточкой, без подложек, «+» точно по
// центру, слева шестерёнка и карандаш, справа пилюля — симметрично.
test('значки над карточкой: шестерёнка, карандаш, «+» по центру, пилюля', () => {
  assert.ok(personNode.includes("title={t('card.edit')}"), 'нет карандаша');
  assert.ok(personNode.includes("title={t('card.openCard')}"), 'нет шестерёнки');
  // Прямоугольная карточка: ряд над верхним краем, «+» — в центре.
  assert.match(personNode, /plus: \{ x: cx, y \}, pencil: \{ x: cx - 22, y \}, gear: \{ x: cx - 42, y \}, pill: \{ x: cx \+ 33, y \}/);
  // Круглая: дуга вокруг фото, «+» на вершине, карандаш и пилюля зеркально.
  assert.match(personNode, /plus: onArc\(arc, arc\.r, 0\)/);
  assert.match(personNode, /const ARC_PENCIL = -28;/);
  assert.match(personNode, /const ARC_PILL_PARTS[^=]*= \[\s*\[27, 40\],\s*\[44, 57\]\s*\];/);
  // Без подложек: золотых кружков у значков больше нет; цель нажатия 24×24.
  assert.doesNotMatch(personNode, /CARD_ICON_CLASS/);
  assert.match(personNode, /const ICON_BUTTON_CLASS =\s*'nopan nodrag absolute z-20 flex h-6 w-6/);
  // Шестерёнка — текстовый знак, иначе Windows рисует цветной эмодзи.
  assert.match(personNode, /const GEAR_GLYPH = '\\u2699\\uFE0E';/);
});

test('боковая панель: кнопки одного размера, «Показать семью» (№9)', () => {
  // Решение владельца 03.10: все кнопки панели во всю ширину, «Удалить из
  // дерева» — того же размера, но красной надписью; новая «Показать семью».
  const drawer = readFileSync(new URL('../src/widgets/person-drawer/ui/PersonDrawer.tsx', import.meta.url), 'utf8');
  const remove = readFileSync(new URL('../src/features/delete-person/ui/DeletePersonButton.tsx', import.meta.url), 'utf8');
  assert.match(drawer, /t\('drawer\.showFamily'\)/, 'нет кнопки «Показать семью»');
  assert.match(drawer, /onShowFamily\(person\.id\)/);
  const armed = remove.match(/onClick=\{\(\) => setArmed\(true\)\}[\s\S]*?className="([^"]*)"/);
  assert.ok(armed, 'нет кнопки удаления');
  assert.match(armed[1], /w-full/, 'кнопка удаления во всю ширину');
  assert.match(armed[1], /rounded-lg/, 'скругление как у остальных');
  assert.match(armed[1], /text-red/, 'надпись красная');
  const show = treeStore.match(/showFamily: \(id\) =>\s*set\(\{([^}]*)\}\)/);
  assert.ok(show, 'нет действия showFamily');
  assert.match(show[1], /lineMode: 'descendants'/);
  assert.match(show[1], /lineFor: id/);
});

test('линия к прежним бракам — пунктиром, к последнему — сплошная (10.10 вечер)', () => {
  // Утром 10.10 владелец велел убрать линии к кольцу совсем; вечером,
  // увидев несколько браков, вернул: «нет пунктиров к бывшим женам и
  // прямой к настоящей» — черточки к прежним жёнам, сплошная к последней
  // (как решение 09.10 по образцу MyHeritage).
  assert.match(treeCanvas, /formerMarriageUnions\.has\(edge\.target\)/, 'холст не различает прежние браки');
  assert.match(treeCanvas, /FORMER_MARRIAGE_STYLE = \{[^}]*strokeDasharray/, 'нет пунктирного стиля');
  assert.match(treeCanvas, /partnerLineSource\(edge\.source, edge\.target, lateUnionRoutes\)/, 'линия к позднему кольцу не от соседа');
});

test('все линии древа одного цвета и толщины: сплошное золото 1 px (10.10 вечер)', () => {
  // Замечание владельца: «линии от родителей к детям и т.д должны быть
  // одного цвета и толщины». Полупрозрачный цвет складывался там, где
  // общий ствол рисуется каждой детской линией заново, и участок выглядел
  // ярче и толще. Сплошной цвет наложений не показывает. Розовыми остаются
  // только пилюли женщин (pillColor в PersonNode, их это не касается).
  assert.match(treeCanvas, /stroke: '#d9a441',/, 'цвет линий не сплошное золото');
  assert.ok(!treeCanvas.includes("stroke: 'rgba("), 'остался полупрозрачный цвет линий');
  assert.match(treeCanvas, /strokeWidth: 1,/, 'толщина линий не 1 px');
});

test('зазоры ряда — как у MyHeritage на карточку 154×71 (этап 2, 10.10)', () => {
  // «Слишком большое расстояние» (вечер 10.10) и решение «40 px как у
  // MyHeritage»: один зазор 40 между всеми соседями в ряду вместо 24/48,
  // супруги через 24 (их 34 × 0,7). Образец — план древа, этап 2.
  const layoutSource = readFileSync(
    new URL('../src/widgets/tree-canvas/model/sugiyamaLayout.ts', import.meta.url),
    'utf8'
  );
  assert.match(layoutSource, /const GAP = 40;/, 'зазор в ряду не 40');
  // Второго зазора «между чужими семьями» больше нет; внутрисемейный
  // IN_FAMILY_GAP (дети разных браков, 24) — другое правило, этап 2.3.
  assert.ok(!layoutSource.includes('const FAMILY_GAP'), 'остался второй зазор между семьями');
  assert.match(layoutSource, /const IN_FAMILY_GAP = 24;/, 'нет внутрисемейного зазора 24');
  assert.match(layoutSource, /const PARTNER_GAP = 24;/, 'зазор супругов не 24');
  // Радиус дуг — 21 (их 30 × 0,7).
  const paths = readFileSync(
    new URL('../src/widgets/tree-canvas/model/edgePaths.ts', import.meta.url),
    'utf8'
  );
  assert.match(paths, /export const CORNER = 21;/, 'радиус дуг не 21');
});

test('«+» над карточкой открывает меню родни; щелчок по карточке — только выбор (№14)', () => {
  // Решение владельца 03.10: «не под, а над, и визуально как раньше,
  // открывается меню»; прежнее открытие щелчком по карточке неудобно.
  assert.ok(personNode.includes("t('card.addRelatives')"), 'нет кнопки «+»');
  assert.ok(personNode.includes('onOpenMenu(person.id)'), '«+» не открывает меню');
  // «+» — на входе линии в карточку, сверху по центру (03.10). С 04.10 —
  // без язычка и без кружка, просто золотой знак (решение владельца).
  assert.ok(personNode.includes('style={{ left: spots.plus.x, top: spots.plus.y }}'), '«+» — на входе линии, сверху по центру');
  assert.ok(!personNode.includes('ADD_TAB_PATH'), 'язычка больше нет');
  const start = treeCanvas.indexOf('const handleNodeClick');
  const body = treeCanvas.slice(start, treeCanvas.indexOf('\n  );', start));
  assert.ok(start > 0, 'нет обработчика щелчка по карточке');
  assert.ok(body.includes('selectPerson(node.id)'), 'щелчок только выбирает');
  assert.ok(!body.includes('ghostsOpen'), 'щелчок по карточке меню не переключает');
});

test('главная персона выделена золотом со свечением, выбранная щелчком — светлой рамкой (№13)', () => {
  // Решение владельца 03.10: «главная персона должна быть выделена, и также та,
  // которая будет выбрана дальше» — выделение у корня линии и переходит с ним.
  // Замечание владельца 10.10: «золотая линия вокруг карточки сильно
  // жирная, сделай тонкой» — обводка 1 px вместо 2, свечение мягче.
  const FOCUS = 'border-accent ring-1 ring-accent/70 shadow-[0_0_10px_rgba(217,164,65,0.35)]';
  assert.ok(personNode.includes(FOCUS), 'нет выделения главной персоны');
  assert.ok(!personNode.includes('ring-2 ring-accent'), 'золотая обводка всё ещё 2 px');
  // Между `isLineRoot ?` и строкой классов стоит пояснение, почему 1 px.
  assert.match(personNode, /isLineRoot[\s\S]{0,300}?\?\s*'border-accent ring-1 ring-accent\/70/, 'карточка: золото — у корня линии');
  assert.match(personNode, /selected\s*\?\s*'border-white\/70/, 'выбранная щелчком — светлая рамка');
  // С 04.10 в «Альбоме» золотом выделено и выбранное фото (решение владельца).
  assert.match(personNode, /<Avatar[^>]*focus=\{isLineRoot \|\| \(album && selected\)\}/, 'круглый шаблон: выделение вокруг фото');
});

// Замечание владельца 04.10: «+» → «Сын» — меню «сразу закрывается и всё».
// Нажатие на пункт меню React Flow принимал за начало сдвига холста, а
// сдвиг закрывает меню (a6753d3): меню исчезало до отпускания кнопки, и
// щелчок пропадал. Пункты меню и «Закрыть» помечены `nopan nodrag`.
test('пункты меню родни не начинают сдвиг холста', () => {
  assert.match(personNode, /className=\{`nopan nodrag absolute z-20 flex \$\{GHOST_SIDE_CLASS\[side\]\}`\}/);
  assert.match(personNode, /className="nopan nodrag absolute bottom-full left-full z-20/);
});

// Замечание владельца 04.10: выпадающие списки раскрывались светлыми —
// «всё должно быть в дизайне нашего сайта и никак иначе».
test('выпадающие списки древа — тёмные, в цветах сайта', () => {
  assert.match(indexCss, /:root\s*\{\s*color-scheme:\s*dark;/);
  assert.match(indexCss, /select option,\s*select optgroup\s*\{\s*background-color:\s*#12293c;\s*color:\s*#fff;/);
  assert.match(indexCss, /select option:checked\s*\{\s*background-color:\s*#d9a441;/);
});

// Замечание владельца 04.10: в круглом шаблоне язычок «+» выглядел
// треуголкой, а золотые кружки закрывали фото. Решение: значки по дуге
// вокруг фото без подложек, пилюля — изогнутая обводка по краю.
test('круглый шаблон: значки по дуге, пилюля — изогнутая обводка', () => {
  assert.match(personNode, /const arc = \{ cx, cy: ROUND_AVATAR_SIZE \/ 2, r: ROUND_AVATAR_SIZE \/ 2 \+ 11 \};/);
  assert.match(personNode, /d=\{arcCapsulePath\(spots\.arc as IconArc, a1, a2\)\}\s*fill="none"/);
  assert.match(personNode, /pointer-events-none absolute left-0 top-0 z-10 overflow-visible/);
});

// Замечание владельца 04.10: линия от родителей проходила сквозь «+» до
// карточки; должна кончаться над «+» — во всех шаблонах.
test('линия от родителей кончается над «+», а не проходит сквозь него', () => {
  assert.match(personNode, /const PLUS_HALF_HEIGHT = 11;/);
  assert.match(personNode, /return -\(iconSpots\(round, width\)\.plus\.y - PLUS_HALF_HEIGHT\);/);
  // Перекладина к детям — посередине между низом родителей (с подписью) и
  // рядом значков ребёнка (замечания 04.10: «линии слились с карточками»,
  // перекладина шла по подписям).
  // С 09.10 у позднего брака линия начинается под карточкой матери (`from`),
  // у остальных — как прежде, от кольца с `busDrop`.
  assert.match(treeCanvas, /: \{ outer, drop: busDrop\(display\.template, album\) \}/);
  assert.match(treeCanvas, /if \(template === 'round'\) return height - ROUND_AVATAR_SIZE \/ 2 - OUT \+ \(album \? 14 : 0\);/);
  assert.match(
    personNode,
    /id="parent-in"[\s\S]{0,160}\{\.\.\.\(lifted \? \{ style: \{ top: -parentInLift\(round, metrics\.width\) \} \} : \{\}\)\}/
  );
  // Замечание владельца 10.10: «линия проходит сквозь плюс». Класс точек
  // от 10.10 ставил `!top-0` с пометкой «важно», и она перебивала поднятую
  // точку входа: линия снова шла сквозь «+» до карточки. Пометка остаётся
  // только там, где подъёма нет («Альбом»).
  assert.match(
    personNode,
    /id="parent-in"\s+className=\{`\$\{HANDLE_CLASS\} \$\{lifted \? '' : '!top-0'\}`\}/,
    '«!top-0» перебивает подъём точки входа — линия идёт сквозь «+»'
  );
  // Без нового замера точка входа оставалась поднятой и после перехода в
  // «Альбом»: линия обрывалась над фото (проверка 04.10).
  assert.match(personNode, /const lifted = Boolean\(onOpenMenu && onAddRelative\);/);
  assert.match(personNode, /updateNodeInternals\(id\);\s*\}, \[id, lifted, template, updateNodeInternals\]\);/);
});

// Замечание владельца 10.10: «скорость прокрутки медленная, увеличь».
// Шаг стал 40 % (19.09: 10 % «слишком медленно» → 25 %; 10.10 — мало и их).
// Вторая причина медленности: каждый щелчок анимируется 80 мс, и быстрые
// щелчки считались от незавершённого масштаба — часть щелчков пропадала.
// Теперь база шага — цель прошлого щелчка, пока щелчки идут подряд.
test('масштаб колесом: шаг 40 %, быстрые щелчки не пропадают (10.10)', () => {
  assert.match(treeCanvas, /const WHEEL_STEP = 1\.4;/, 'шаг масштаба не 40 %');
  assert.match(treeCanvas, /event\.deltaY < 0 \? WHEEL_STEP : 1 \/ WHEEL_STEP/, 'шаг не применяется к колесу');
  assert.match(treeCanvas, /wheelTarget\.current = \{ zoom, at: performance\.now\(\) \}/, 'цель щелчка не запоминается');
  assert.match(treeCanvas, /zoomTo\(zoom, \{ duration: 80 \}\)/, 'масштаб не идёт к цели цепочки');
});
