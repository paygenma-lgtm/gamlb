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
    /rounded-xl border bg-white\/5 /,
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

  assert.match(personNode, /h-\[2px\] w-\[7px\]/, 'нет перемычки между пилюлями');
  // Сознательное расхождение 24.09: скрепка поднята с -15px на -22px по слову
  // владельца, и ножка удлинена на те же 7px (9 → 16), чтобы доходить до карточки.
  assert.match(personNode, /-top-\[22px\] right-\[10px\]/, 'скрепка не поднята над карточкой');
  assert.match(personNode, /h-\[16px\] w-\[2px\]/, 'нет ножки под пилюлями');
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
  const bySex = personNode.match(/background: pillColor\(person, isLineRoot\)/g) ?? [];
  const byLine = personNode.match(/background: PILL_LINE_COLOR/g) ?? [];
  assert.equal(bySex.length, 2, 'по полу должны краситься только две пилюли');
  assert.equal(byLine.length, 2, 'перемычка и ножка должны брать общий цвет линий');

  // Линии родословной того же цвета — на экране один золотой на все линии.
  assert.match(treeCanvas, /stroke: 'rgba\(217,164,65/);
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
  // Кнопка «Закрыть ✕» — светлая пилюля, как кнопки добавления.
  const closeAt = personNode.indexOf("aria-label={t('card.closeRelatives')}");
  assert.notEqual(closeAt, -1, 'нет кнопки закрытия меню');
  const before = personNode.slice(0, closeAt);
  assert.match(before.slice(-700), /bg-\[#eef1f5\]/);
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
  assert.match(personNode, /⚙/, 'нет значка шестерёнки');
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

test('в карточку помещаются имя, полная дата и место', () => {
  // Самые длинные строки из дерева владельца при нынешних размерах шрифта:
  // имя около 130 px, полная дата около 138 px, место около 143 px.
  // Под текст остаётся ширина минус отступы (24), фотография и просвет (8).
  const declared = metrics.match(/compact: \{ width: (\d+),[\s\S]*?standard: \{ width: (\d+),/);
  assert.ok(declared, 'не удалось прочитать ширины шаблонов');
  const compactText = Number(declared[1]) - 24 - 46 - 8;
  const standardText = Number(declared[2]) - 24 - 36 - 8;
  assert.ok(compactText >= 145, `в компактной карточке под текст ${compactText} px — мало для даты`);
  assert.ok(standardText >= 150, `в обычной карточке под текст ${standardText} px — мало для места`);
});

test('двойной клик открывает панель, но не приближает дерево', () => {
  // React Flow по умолчанию масштабирует холст двойным кликом, и дерево
  // прыгало ближе при каждом открытии карточки (замечание владельца 25.09).
  assert.match(treeCanvas, /zoomOnDoubleClick=\{false\}/);
});


test('карандаш стоит слева, шестерёнка справа', () => {
  // Решение владельца 25.09. У прямоугольных шаблонов это углы рамки, у
  // круглого — края круга фотографии на одной высоте.
  const pencil = personNode.indexOf("title={t('card.edit')}");
  const gear = personNode.indexOf("title={t('card.openCard')}");
  assert.ok(pencil !== -1 && gear !== -1, 'на карточке должны быть обе кнопки');
  const pencilStyle = personNode.slice(pencil - 400, pencil);
  const gearStyle = personNode.slice(gear - 400, gear);
  assert.match(pencilStyle, /\{ left: 3, bottom: 3 \}/, 'карандаш должен стоять слева');
  assert.match(gearStyle, /\{ right: 3, bottom: 3 \}/, 'шестерёнка должна стоять справа');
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

test('линия ко второй и третьей жене — пунктиром (№12)', () => {
  // Решение владельца 03.10: если мужчина был женат 2–3 раза, линия ко второй
  // и третьей жене — черточками.
  assert.match(treeCanvas, /laterMarriageUnions\.has\(edge\.target\)/, 'холст не различает повторные браки');
  assert.match(treeCanvas, /LATER_MARRIAGE_STYLE = \{[^}]*strokeDasharray/, 'нет пунктирного стиля');
});

test('«+» над карточкой открывает меню родни; щелчок по карточке — только выбор (№14)', () => {
  // Решение владельца 03.10: «не под, а над, и визуально как раньше,
  // открывается меню»; прежнее открытие щелчком по карточке неудобно.
  assert.ok(personNode.includes("t('card.addRelatives')"), 'нет кнопки «+»');
  assert.ok(personNode.includes('onOpenMenu(person.id)'), '«+» не открывает меню');
  // Уточнение 03.10: «+» — на входе линии в карточку, сверху по центру, и
  // в виде язычка, как у MyHeritage (а не круглой кнопки).
  assert.ok(personNode.includes('-top-[16px] left-1/2'), '«+» — на входе линии, сверху по центру');
  assert.ok(personNode.includes('ADD_TAB_PATH'), '«+» — язычок, а не круг');
  assert.ok(!personNode.includes('h-[18px] w-[18px] -translate-x-1/2 items-center justify-center rounded-full bg-accent'), 'круглой кнопки больше нет');
  const start = treeCanvas.indexOf('const handleNodeClick');
  const body = treeCanvas.slice(start, treeCanvas.indexOf('\n  );', start));
  assert.ok(start > 0, 'нет обработчика щелчка по карточке');
  assert.ok(body.includes('selectPerson(node.id)'), 'щелчок только выбирает');
  assert.ok(!body.includes('ghostsOpen'), 'щелчок по карточке меню не переключает');
});

test('главная персона выделена золотом со свечением, выбранная щелчком — светлой рамкой (№13)', () => {
  // Решение владельца 03.10: «главная персона должна быть выделена, и также та,
  // которая будет выбрана дальше» — выделение у корня линии и переходит с ним.
  const FOCUS = 'border-accent ring-2 ring-accent/60 shadow-[0_0_16px_rgba(217,164,65,0.45)]';
  assert.ok(personNode.includes(FOCUS), 'нет выделения главной персоны');
  assert.match(personNode, /isLineRoot\s*\?\s*'border-accent ring-2 ring-accent\/60/, 'карточка: золото — у корня линии');
  assert.match(personNode, /selected\s*\?\s*'border-white\/70/, 'выбранная щелчком — светлая рамка');
  assert.match(personNode, /<Avatar[^>]*focus=\{isLineRoot\}/, 'круглый шаблон: выделение вокруг фото');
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

// Замечание владельца 04.10: в круглом шаблоне язычок «+» над фото выглядел
// треуголкой. Там «+» — золотой кружок, как карандаш и шестерёнка; в
// прямоугольной карточке язычок остаётся.
test('круглый шаблон: «+» — золотой кружок на верхнем краю фото', () => {
  assert.match(personNode, /\{onOpenMenu && onAddRelative && round \? \(/);
  assert.match(personNode, /className=\{`\$\{CARD_ICON_CLASS\} -top-\[9px\] left-1\/2 -translate-x-1\/2/);
  assert.match(personNode, /\{onOpenMenu && onAddRelative && !round \? \(/);
});
