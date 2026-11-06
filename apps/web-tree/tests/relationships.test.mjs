// «Отношения»: путь между двумя людьми, слово родства, сторона, раскладка схемы, разметка SVG.
//
// Проверяется то, что видит человек: слово в заголовке, подписи на стрелках, кто стоит на схеме и где,
// что чужое имя не попадает в разметку сырым, что огромная цепочка не ломает PNG.
// Модули на TypeScript импортируются напрямую: node 22 снимает типы сам.
//
// Запуск: node --test apps/web-tree/tests/relationships.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = await import('../src/features/relationships/model/relationPath.ts');
const layoutMod = await import('../src/features/relationships/model/diagramLayout.ts');
const svgMod = await import('../src/features/relationships/model/diagramSvg.ts');
const words = await import('../src/features/relationships/model/relationWords.ts');

const { analyzeRelation, buildRelationEdges, relationReach, relationPathTo, sortedRelationships } = path;
const { layoutRelationDiagram, DIAGRAM } = layoutMod;
const { buildDiagramSvg, escapeXml, wrapName, pngScale, diagramSize } = svgMod;

// Семья: дед g1 и бабушка g2 (супруги), их сыновья dad и unc; у dad и mum сын me; у unc дочь cousin;
// у me жена w, её родители wf и wm.
const SEX = { g1: 'male', g2: 'female', dad: 'male', unc: 'male', mum: 'female', me: 'male', cousin: 'female', w: 'female', wf: 'male', wm: 'female', hid: 'unknown' };
const people = new Map(Object.entries(SEX).map(([id, sex]) => [id, { id, sex }]));
let tick = 0;
const link = (type, a, b) => ({ id: `r${String(++tick).padStart(3, '0')}`, treeId: 't', type, fromPersonId: a, toPersonId: b, createdAt: `2026-01-01T00:00:${String(tick).padStart(2, '0')}Z` });
const parent = (p, c) => link('parent', p, c);
const spouse = (a, b) => link('spouse', a, b);
const RELS = [
  spouse('g1', 'g2'),
  parent('g1', 'dad'), parent('g2', 'dad'), parent('g1', 'unc'), parent('g2', 'unc'),
  spouse('dad', 'mum'), parent('dad', 'me'), parent('mum', 'me'), parent('unc', 'cousin'),
  spouse('me', 'w'), parent('wf', 'w'), parent('wm', 'w')
];

const relate = (from, to, rels = RELS, ppl = people) => analyzeRelation(ppl, rels, relationReach(buildRelationEdges(rels), from), from, to);

test('двоюродная: слово, форма пути, сторона и общий предок с другим родителем', () => {
  const r = relate('me', 'cousin');
  assert.equal(r.status, 'found');
  assert.equal(r.key, 'rel-cousin');
  assert.deepEqual(r.blood, { up: 2, down: 2 });
  assert.equal(r.side, 'paternal');
  assert.equal(r.reverseKey, 'rel-cousin');
  assert.equal(r.nodes.length, 5);
  const ancestor = r.nodes[2];
  assert.ok(['g1', 'g2'].includes(ancestor));
  assert.equal(r.otherParentId, ancestor === 'g1' ? 'g2' : 'g1');
});

test('дед, дядя, зять, тесть: слова и сторона по правилам сервера', () => {
  assert.equal(relate('me', 'g1').key, 'rel-grandfather');
  assert.equal(relate('me', 'g1').side, 'paternal');
  assert.deepEqual(relate('me', 'g1').blood, { up: 2, down: 0 });
  assert.equal(relate('me', 'unc').key, 'rel-uncle');
  assert.equal(relate('me', 'unc').side, 'paternal');
  assert.equal(relate('me', 'wf').key, 'rel-wifes-father');
  assert.equal(relate('me', 'wf').blood, null);
  assert.equal(relate('me', 'wf').side, null);
  assert.equal(relate('wf', 'me').key, 'rel-son-in-law');
  assert.equal(relate('me', 'dad').key, 'rel-father');
  assert.equal(relate('me', 'dad').side, null, 'у родителя стороны нет');
  assert.equal(relate('me', 'w').key, 'rel-wife');
  assert.equal(relate('dad', 'cousin').key, 'rel-niece');
  assert.equal(relate('dad', 'cousin').side, null);
});

test('сторона: мать — «по линии матери»; неизвестный пол первого родителя — стороны нет', () => {
  const rels = [parent('gm', 'mum'), parent('mum', 'me')];
  const ppl = new Map([['gm', { id: 'gm', sex: 'female' }], ['mum', { id: 'mum', sex: 'female' }], ['me', { id: 'me', sex: 'male' }]]);
  const r = relate('me', 'gm', rels, ppl);
  assert.equal(r.key, 'rel-grandmother');
  assert.equal(r.side, 'maternal');
  const hidden = new Map([['gm', { id: 'gm', sex: 'female' }], ['mum', { id: 'mum', sex: 'unknown' }], ['me', { id: 'me', sex: 'male' }]]);
  const h = relate('me', 'gm', rels, hidden);
  assert.equal(h.key, 'rel-grandmother');
  assert.equal(h.side, null, 'пол родителя скрыт — сторону не угадываем');
});

test('тот же человек, нет связи, нет в дереве; связь sibling поиск не учитывает', () => {
  assert.equal(relate('me', 'me').status, 'same');
  assert.equal(relate('me', 'hid').status, 'none');
  assert.equal(relate('me', 'nobody').status, 'missing');
  assert.equal(relate('nobody', 'me').status, 'missing');
  const rels = [{ ...link('sibling', 'me', 'hid') }];
  assert.equal(relate('me', 'hid', rels).status, 'none');
});

test('цикл в данных не зацикливает поиск; путь без повторов', () => {
  const rels = [parent('a', 'b'), parent('b', 'a'), parent('b', 'c')];
  const ppl = new Map(['a', 'b', 'c'].map((id) => [id, { id, sex: 'unknown' }]));
  const r = relate('a', 'c', rels, ppl);
  assert.equal(r.status, 'found');
  assert.equal(new Set(r.nodes).size, r.nodes.length);
});

test('порядок связей как на сервере: по времени, при равенстве — по id; равные пути выбираются стабильно', () => {
  const same = '2026-01-01T00:00:00Z';
  const rels = [
    { id: 'b', treeId: 't', type: 'parent', fromPersonId: 'p2', toPersonId: 'kid', createdAt: same },
    { id: 'a', treeId: 't', type: 'parent', fromPersonId: 'p1', toPersonId: 'kid', createdAt: same }
  ];
  assert.deepEqual(sortedRelationships(rels).map((x) => x.id), ['a', 'b']);
  const edges = buildRelationEdges(rels);
  assert.equal(edges.get('kid')[0].to, 'p1');
  // Те же связи в другом порядке дают тот же обход.
  const reach1 = relationReach(buildRelationEdges(rels), 'kid');
  const reach2 = relationReach(buildRelationEdges([...rels].reverse()), 'kid');
  assert.deepEqual([...reach1], [...reach2]);
  // Исходный массив не перемешан.
  assert.deepEqual(rels.map((x) => x.id), ['b', 'a']);
});

test('двое полных братьев: путь через одного родителя, второй родитель показан рядом', () => {
  const rels = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('m', 'y')];
  const ppl = new Map([['f', { id: 'f', sex: 'male' }], ['m', { id: 'm', sex: 'female' }], ['x', { id: 'x', sex: 'male' }], ['y', { id: 'y', sex: 'female' }]]);
  const r = relate('x', 'y', rels, ppl);
  assert.equal(r.key, 'rel-sister');
  assert.equal(r.otherParentId, 'm', 'выбран отец f (связь раньше), мать — второй родитель');
  assert.equal(r.side, null);
  // Полубрат: один общий родитель — второго нет.
  const half = [parent('f', 'x'), parent('m', 'x'), parent('f', 'z'), parent('n', 'z')];
  const ppl2 = new Map([...ppl, ['z', { id: 'z', sex: 'male' }], ['n', { id: 'n', sex: 'female' }]]);
  assert.equal(relate('x', 'z', half, ppl2).otherParentId, null);
});

test('раскладка: двоюродная — две ветви, предок с другим родителем сверху, точные координаты', () => {
  const r = relate('me', 'cousin');
  const layout = layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => SEX[id] });
  assert.equal(layout.shape, 'branches');
  assert.equal(layout.nodes.length, 6);
  assert.equal(layout.links.length, 4);
  assert.notEqual(layout.couple, null);
  assert.equal(layout.width, 2 * 24 + 2 * 210 + 96);
  assert.equal(layout.height, 2 * 24 + 3 * 72 + 2 * 56);
  const byRole = (role) => layout.nodes.filter((n) => n.role === role);
  assert.equal(byRole('from')[0].id, 'me');
  assert.equal(byRole('to')[0].id, 'cousin');
  assert.equal(byRole('from')[0].x, 24);
  assert.equal(byRole('to')[0].x, 24 + 210 + 96);
  assert.equal(byRole('from')[0].y, 24 + 2 * (72 + 56), 'человек 1 на нижнем ряду');
  assert.equal(byRole('ancestor')[0].y, 24);
  assert.equal(byRole('ancestor')[0].x, 54);
  assert.equal(byRole('other-parent')[0].x, 54 + 210 + 36);
  // Подписи: слева вверх по полу родителя (me→dad→g), справа вниз по полу ребёнка (unc→cousin — дочь).
  const keys = layout.links.map((l) => l.labelKey);
  assert.deepEqual(keys.slice(0, 2), ['rel-father', layout.nodes.find((n) => n.role === 'ancestor').id === 'g1' ? 'rel-father' : 'rel-mother']);
  assert.ok(keys.includes('rel-daughter'));
  assert.ok(keys.includes('rel-son'));
  // Ни один узел не наезжает на другой.
  for (const a of layout.nodes) for (const b of layout.nodes) {
    if (a === b) continue;
    const overlap = a.x < b.x + 210 && b.x < a.x + 210 && a.y < b.y + 72 && b.y < a.y + 72;
    assert.equal(overlap, false, `${a.id} и ${b.id} пересекаются`);
  }
});

test('раскладка: предок — цепочка перевёрнута (предок сверху, стрелки вверх); брак — цепочка сверху вниз', () => {
  const g = relate('me', 'g1');
  const up = layoutRelationDiagram({ nodes: g.nodes, kinds: g.kinds, blood: g.blood, otherParentId: g.otherParentId, sexOf: (id) => SEX[id] });
  assert.equal(up.shape, 'chain');
  assert.equal(up.width, 2 * 24 + 210);
  assert.equal(up.nodes[0].id, 'g1');
  assert.equal(up.nodes[0].role, 'to');
  assert.equal(up.nodes[up.nodes.length - 1].id, 'me');
  assert.ok(up.links.every((l) => l.arrow.dir === 'up'));
  assert.deepEqual(up.links.map((l) => l.labelKey), ['rel-father', 'rel-father']);

  const wf = relate('me', 'wf');
  const chain = layoutRelationDiagram({ nodes: wf.nodes, kinds: wf.kinds, blood: wf.blood, otherParentId: wf.otherParentId, sexOf: (id) => SEX[id] });
  assert.equal(chain.nodes[0].id, 'me');
  assert.ok(chain.links.every((l) => l.arrow.dir === 'down'));
  assert.deepEqual(chain.links.map((l) => l.labelKey), ['rel-wife', 'rel-father']);
  assert.equal(chain.height, 2 * 24 + 3 * 72 + 2 * 56);
});

test('скрытый человек на схеме: подписи нейтральные, пол не угадывается', () => {
  const rels = [parent('hid', 'me')];
  const ppl = new Map([['hid', { id: 'hid', sex: 'unknown' }], ['me', { id: 'me', sex: 'male' }]]);
  const r = relate('me', 'hid', rels, ppl);
  assert.equal(r.key, 'rel-parent');
  const layout = layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => ppl.get(id).sex });
  assert.deepEqual(layout.links.map((l) => l.labelKey), ['rel-parent']);
});

test('очень длинная цепочка: рисуется целиком, нумерация рядов без наложений', () => {
  const n = 120;
  const nodes = Array.from({ length: n }, (_, i) => `p${i}`);
  const kinds = Array.from({ length: n - 1 }, () => 'spouse');
  const layout = layoutRelationDiagram({ nodes, kinds, blood: null, otherParentId: null, sexOf: () => null });
  assert.equal(layout.nodes.length, n);
  assert.equal(layout.links.length, n - 1);
  assert.equal(layout.height, 24 * 2 + n * 72 + (n - 1) * 56);
  const ys = layout.nodes.map((x) => x.y);
  assert.equal(new Set(ys).size, n);
});

const card = (over = {}) => ({ name: 'Иван Петров', years: '1911 – 1971', initials: 'ИП', masked: false, crop: { offsetX: 50, offsetY: 50, scale: 100 }, ...over });

test('SVG: имя с разметкой экранируется, чужой адрес не попадает в разметку неэкранированным', () => {
  const r = relate('me', 'dad');
  const layout = layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => SEX[id] });
  const evil = '<script>alert(1)</script> "x" & \'y\'';
  const svg = buildDiagramSvg(layout, (id) => card({ name: evil, avatarHref: id === 'me' ? '/a?x="><b>' : undefined }), (k) => k, { title: evil });
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('<b>'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  assert.equal(escapeXml(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
});

test('SVG: скрытый — силуэт без фото и инициалов; фото подменяется для файла; заголовок расширяет узкую цепочку', () => {
  const r = relate('me', 'dad');
  const layout = layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => SEX[id] });
  const hidden = buildDiagramSvg(layout, () => card({ masked: true, name: '<Скрыто> Мюллер', avatarHref: '/secret.png', initials: 'ZZ' }), (k) => k);
  assert.ok(!hidden.includes('secret.png'), 'у скрытого фото не рисуется');
  assert.ok(!hidden.includes('>ZZ<'), 'у скрытого инициалов нет');
  const photo = buildDiagramSvg(layout, () => card({ avatarHref: '/p.png' }), (k) => k, { resolveHref: (h) => 'data:image/png;base64,AAA' + h.length });
  assert.ok(photo.includes('href="data:image/png;base64,AAA6"'));
  const plain = buildDiagramSvg(layout, () => card(), (k) => k);
  const titled = buildDiagramSvg(layout, () => card(), (k) => k, { title: 'Заголовок' });
  assert.equal(diagramSize(layout, false).width, layout.width);
  assert.equal(diagramSize(layout, true).width, 640);
  assert.equal(diagramSize(layout, true).height, layout.height + 56);
  assert.ok(titled.includes('Заголовок'));
  assert.ok(!plain.includes('Заголовок'));
});

test('заголовок: чужое имя не ломает шаблон ($&, $\', {b}, {word}), неизвестный маркер остаётся как есть', () => {
  const tpl = 'Родство {b} с {a}: {word}';
  assert.equal(words.fillTemplate(tpl, { a: "A$'B", b: 'X{word}Y', word: 'брат' }), "Родство X{word}Y с A$'B: брат");
  assert.equal(words.fillTemplate(tpl, { a: '$&', b: '$`', word: '$1' }), 'Родство $` с $&: $1');
  assert.equal(words.fillTemplate('{a} {zz}', { a: 'x' }), 'x {zz}');
});

test('SVG: карточка — кнопка для клавиатуры (Tab, Enter), подпись — имя в экранированном виде', () => {
  const r = relate('me', 'dad');
  const layout = layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => SEX[id] });
  const svg = buildDiagramSvg(layout, () => card({ name: 'A"<b>' }), (k) => k);
  assert.equal((svg.match(/role="button" tabindex="0" aria-label="A&quot;&lt;b&gt;"/g) ?? []).length, layout.nodes.length);
  assert.ok(!svg.includes('<b>'));
});

test('имя в строки: границы слов, не больше двух строк, многоточие', () => {
  assert.deepEqual(wrapName('Анна Мюллер'), ['Анна Мюллер']);
  assert.deepEqual(wrapName('Александр Константинович Рейтенбах'), ['Александр', 'Константинович…']);
  assert.deepEqual(wrapName('Ab'.repeat(40)), ['Ab'.repeat(7) + '…']);
  assert.deepEqual(wrapName(''), []);
  assert.ok(wrapName('а б в г д е ж з и к л м н о п р с т у ф х ц').length <= 2);
});

test('масштаб PNG: до 2×, в пределах браузера; слишком большая картинка — null (останется SVG)', () => {
  assert.equal(pngScale(564, 376), 2);
  const long = pngScale(258, 128 * 100 - 8);
  assert.ok(long > 1 && long < 2, 'цепочка из 100 человек влезает с уменьшением: ' + long);
  assert.ok(Math.round(258 * long) <= 16384 && Math.round((128 * 100 - 8) * long) <= 16384);
  assert.equal(pngScale(258, 100000), null);
  assert.equal(pngScale(40000, 100), null);
});

test('слова: три языка, скрытый регистр, нет ключа — «Родственник», неизвестный язык — немецкий', () => {
  assert.equal(words.relationWord('ru', 'rel-son-in-law'), 'Зять');
  assert.equal(words.relationWordInline('ru', 'rel-cousin-uncle'), 'двоюродный дядя');
  assert.equal(words.relationWordInline('en', 'rel-son-in-law'), 'son-in-law');
  assert.equal(words.relationWordInline('de', 'rel-son-in-law'), 'Schwiegersohn');
  assert.equal(words.relationWord('de', 'rel-no-such-key'), 'Verwandt');
  assert.equal(words.relationWord('fr', 'rel-father'), 'Vater');
  for (const lang of ['de', 'en', 'ru']) {
    const table = words.relationWordTable(lang);
    for (const value of Object.values(table)) assert.ok(value.length > 0);
  }
  for (const lang of ['de', 'en']) {
    for (const value of Object.values(words.relationWordTable(lang))) assert.doesNotMatch(value, /[А-Яа-яЁё]/, lang);
  }
});

test('подключение: кнопка на панели, вид в хранилище, ветка в App, после обновления страницы — холст', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const store = read('../src/shared/model/treeStore.ts');
  assert.match(store, /'ancestors' \| 'dna' \| 'relationships'/);
  assert.match(store, /openRelationships:/);
  assert.match(store, /view: 'relationships'[\s\S]{0,120}drawerOpen: false/);
  const toolbar = read('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx');
  assert.match(toolbar, /label=\{t\('toolbar\.relationships'\)\}/);
  assert.match(toolbar, /openRelationships\(selectedPersonId\)/);
  const app = read('../src/app/App.tsx');
  assert.match(app, /view === 'relationships' \? \(\s*<RelationshipsPage/);
});

test('на странице нет русских строк вне комментариев (всё через t())', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const file of ['../src/features/relationships/ui/RelationshipsPage.tsx', '../src/features/relationships/lib/exportDiagram.ts', '../src/features/relationships/model/diagramSvg.ts', '../src/features/relationships/model/diagramLayout.ts']) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, /[А-Яа-яЁё]/, file);
  }
});
