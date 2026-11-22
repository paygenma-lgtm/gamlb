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

const layoutOf = (r, sexOf = (id) => SEX[id]) => layoutRelationDiagram({ nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf });
const noOverlap = (layout) => {
  for (const a of layout.nodes) for (const b of layout.nodes) {
    if (a === b) continue;
    const overlap = a.x < b.x + 120 && b.x < a.x + 120 && a.y < b.y + 96 && b.y < a.y + 96;
    assert.equal(overlap, false, a.id + ' и ' + b.id + ' пересекаются');
  }
};

test('раскладка: двоюродная — две колонки, пара предков по центру, мужчина слева, точные координаты', () => {
  const layout = layoutOf(relate('me', 'cousin'));
  assert.equal(layout.shape, 'branches');
  assert.equal(layout.nodes.length, 6);
  // Стрелка между детьми предка в ряду 1 и по одной стрелке в каждой колонке ниже.
  assert.equal(layout.links.length, 3);
  assert.equal(layout.joins.length, 3);
  assert.notEqual(layout.couple, null);
  assert.equal(layout.width, 2 * 24 + 2 * 120 + 120);
  assert.equal(layout.height, 2 * 24 + 3 * 96 + 2 * 64);
  const byRole = (role) => layout.nodes.filter((n) => n.role === role);
  assert.equal(byRole('from')[0].id, 'me');
  assert.equal(byRole('to')[0].id, 'cousin');
  assert.equal(byRole('from')[0].x, 24);
  assert.equal(byRole('to')[0].x, 24 + 120 + 120);
  assert.equal(byRole('from')[0].y, 24 + 2 * (96 + 64), 'человек 1 на нижнем ряду');
  assert.equal(byRole('ancestor')[0].y, 24);
  // Пара по центру между колонками: середина просвета между карточками пары = середина схемы.
  const mid = 24 + (2 * 120 + 120) / 2;
  const pair = [byRole('ancestor')[0], byRole('other-parent')[0]].sort((p, q) => p.x - q.x);
  assert.equal(pair[0].x + 120 + 36 / 2, mid);
  assert.equal(pair[1].x, mid + 36 / 2);
  assert.equal(SEX[pair[0].id], 'male', 'мужчина слева');
  assert.equal(SEX[pair[1].id], 'female', 'женщина справа');
  assert.deepEqual(layout.couple, { x1: pair[0].x + 120, x2: pair[1].x, y: 24 + 48 });
  // Скобка: вертикаль от середины линии пары, дальше два спуска с дугами к верху карточек ряда 1.
  assert.equal(layout.joins[0], 'M' + mid + ' ' + (24 + 48) + ' V' + (24 + 160 - 32));
  assert.match(layout.joins[1], /^M204 152 H\d+ Q\d+ 152 \d+ 164 V184$/);
  assert.match(layout.joins[2], /^M204 152 H\d+ Q\d+ 152 \d+ 164 V184$/);
  // Подписи: стрелка между детьми предка, дальше слова по колонкам; подписи у скобки нет.
  const keys = layout.links.map((l) => l.labelKey);
  assert.ok(['rel-brother', 'rel-sister', 'rel-sibling'].includes(keys[0]), keys[0]);
  assert.ok(keys.includes('rel-father') && keys.includes('rel-daughter'));
  assert.equal(layout.links[0].arrow.dir, 'right');
  assert.equal(layout.links[0].labelAnchor, 'middle');
  assert.deepEqual(layout.peers, [{ degree: 1, x: mid, y: 24 + 2 * 160 + 48 }]);
  noOverlap(layout);
});

test('раскладка: женщина всегда справа, даже если предок — женщина', () => {
  const fam = [parent('m', 'x'), parent('m', 'y'), parent('f', 'x'), parent('f', 'y')];
  const sexes = { m: 'female', f: 'male', x: 'male', y: 'female' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const r = relate('x', 'y', fam, ppl);
  assert.equal(r.nodes[r.blood.up], 'm', 'предок — мать (её связь раньше)');
  const layout = layoutOf(r, (id) => sexes[id]);
  const top = layout.nodes.filter((n) => n.y === 24).sort((p, q) => p.x - q.x);
  assert.deepEqual(top.map((n) => n.id), ['f', 'm'], 'отец слева, мать справа');
  assert.equal(top.find((n) => n.id === 'm').role, 'ancestor');
  // У отца пол неизвестен, предок — женщина: она справа.
  const unknown = layoutOf(r, (id) => (id === 'f' ? null : sexes[id]));
  assert.deepEqual(unknown.nodes.filter((n) => n.y === 24).sort((p, q) => p.x - q.x).map((n) => n.id), ['f', 'm']);
  // У обоих пол неизвестен — предок слева.
  const none = layoutOf(r, (id) => (id === 'm' || id === 'f' ? null : sexes[id]));
  assert.deepEqual(none.nodes.filter((n) => n.y === 24).sort((p, q) => p.x - q.x).map((n) => n.id), ['m', 'f']);
});

test('раскладка: братья — родители сверху, скобка, стрелка «Брат», подписи у скобки нет', () => {
  const fam = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('m', 'y')];
  const sexes = { f: 'male', m: 'female', x: 'male', y: 'male' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const layout = layoutOf(relate('x', 'y', fam, ppl), (id) => sexes[id]);
  assert.equal(layout.nodes.length, 4);
  assert.equal(layout.links.length, 1);
  assert.equal(layout.links[0].labelKey, 'rel-brother');
  assert.equal(layout.links[0].arrow.dir, 'right');
  assert.equal(layout.joins.length, 3);
  assert.deepEqual(layout.peers, []);
  assert.equal(layout.height, 2 * 24 + 2 * 96 + 64);
  assert.equal(layout.links[0].d, 'M144 232 H264', 'стрелка идёт от левой карточки к правой по центру ряда');
  noOverlap(layout);
});

test('раскладка: один общий родитель — одинокий предок по центру, скобка от низа его карточки', () => {
  const half = [parent('f', 'x'), parent('m', 'x'), parent('f', 'z'), parent('n', 'z')];
  const sexes = { f: 'male', m: 'female', n: 'female', x: 'male', z: 'female' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const layout = layoutOf(relate('x', 'z', half, ppl), (id) => sexes[id]);
  assert.equal(layout.couple, null);
  const top = layout.nodes.filter((n) => n.y === 24);
  assert.equal(top.length, 1);
  assert.equal(top[0].x, 204 - 60);
  assert.equal(layout.joins[0], 'M204 120 V152');
  assert.equal(layout.links[0].labelKey, 'rel-sister');
});

test('раскладка: подпись между колонками на каждой строке, где слева и справа люди одного колена', () => {
  // Троюродные: по три шага вверх и вниз от общего предка A.
  const rels = [];
  const chainOf = (prefix) => { let up = 'A'; for (let i = 1; i <= 3; i++) { rels.push(parent(up, prefix + i)); up = prefix + i; } };
  chainOf('l'); chainOf('r');
  const sexes = { A: 'male' };
  for (const id of ['l1', 'l2', 'l3', 'r1', 'r2', 'r3']) sexes[id] = 'male';
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const r = relate('l3', 'r3', rels, ppl);
  assert.deepEqual([r.blood.up, r.blood.down], [3, 3]);
  const layout = layoutOf(r, (id) => sexes[id]);
  assert.deepEqual(layout.peers.map((p) => p.degree), [1, 2]);
  assert.equal(layout.links.length, 1 + 2 + 2, 'стрелка между детьми и по две вертикальных в колонках');
  assert.equal(layout.height, 2 * 24 + 4 * 96 + 3 * 64);
  noOverlap(layout);
  // Разная глубина веток: подписи между колонками только на строках, куда дошли обе колонки.
  const uneven = layoutOf(relate('l3', 'r1', rels, ppl), (id) => sexes[id]);
  assert.deepEqual(uneven.peers, []);
  assert.equal(uneven.height, 2 * 24 + 4 * 96 + 3 * 64, 'высота по длинной ветви');
  noOverlap(uneven);
});

test('единокровные и единоутробные: слово в заголовке, обратное слово и неполные данные', () => {
  const sexes = { f: 'male', m: 'female', n: 'female', o: 'male', x: 'male', y: 'female', z: 'male', p: 'male' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  // x: отец f, мать m. y: отец f, мать n. z: мать m, отец o. p: отец f, второй родитель не записан.
  const rels = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('n', 'y'), parent('m', 'z'), parent('o', 'z'), parent('f', 'p')];
  const xy = relate('x', 'y', rels, ppl);
  assert.equal(xy.key, 'rel-half-sister-paternal');
  assert.equal(xy.reverseKey, 'rel-half-brother-paternal');
  assert.equal(xy.otherParentId, null);
  const xz = relate('x', 'z', rels, ppl);
  assert.equal(xz.key, 'rel-half-brother-maternal');
  assert.equal(xz.reverseKey, 'rel-half-brother-maternal');
  assert.equal(relate('z', 'x', rels, ppl).key, 'rel-half-brother-maternal');
  // Неполные данные: у p записан только отец — обычное слово, ничего не выдумываем.
  assert.equal(relate('x', 'p', rels, ppl).key, 'rel-brother');
  assert.equal(relate('p', 'x', rels, ppl).key, 'rel-brother');
  // Полные: два общих родителя.
  const fullRels = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('m', 'y')];
  assert.equal(relate('x', 'y', fullRels, ppl).key, 'rel-sister');
  // Пол общего родителя скрыт: слово обычное.
  const hiddenPpl = new Map([...ppl, ['f', { id: 'f', sex: 'unknown' }]]);
  assert.equal(relate('x', 'y', rels, hiddenPpl).key, 'rel-sister');
  // Слова в таблице экрана на трёх языках.
  assert.equal(words.relationWord('ru', xy.key), 'Единокровная сестра');
  assert.equal(words.relationWord('ru', xz.key), 'Единоутробный брат');
  assert.equal(words.relationWord('de', xy.key), 'Halbschwester');
  assert.equal(words.relationWord('en', xz.key), 'Half-brother');
});

test('раскладка: подпись стрелки между детьми предка — единокровная, единоутробная; без признака — как раньше', () => {
  const sexes = { f: 'male', m: 'female', n: 'female', x: 'male', y: 'female' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const rels = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('n', 'y')];
  const r = relate('x', 'y', rels, ppl);
  const base = { nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId, sexOf: (id) => sexes[id] };
  const byChild = path.parentsByChild(rels);
  const halfSideOf = (ancestorId, left, right) => path.halfSiblingSide(byChild, left, right, ancestorId, sexes[ancestorId] ?? null);
  const withHalf = layoutRelationDiagram({ ...base, halfSideOf });
  assert.equal(withHalf.links[0].labelKey, 'rel-half-sister-paternal');
  // Без halfSideOf (старые вызовы) подпись прежняя, геометрия та же.
  const plain = layoutRelationDiagram(base);
  assert.equal(plain.links[0].labelKey, 'rel-sister');
  assert.equal(withHalf.links[0].d, plain.links[0].d);
  assert.equal(withHalf.width, plain.width);
  assert.equal(withHalf.height, plain.height);
  // Общая мать: единоутробная.
  const sexes2 = { f: 'male', m: 'female', o: 'male', x: 'male', z: 'male' };
  const ppl2 = new Map(Object.entries(sexes2).map(([id, sex]) => [id, { id, sex }]));
  const rels2 = [parent('f', 'x'), parent('m', 'x'), parent('m', 'z'), parent('o', 'z')];
  const r2 = relate('x', 'z', rels2, ppl2);
  const byChild2 = path.parentsByChild(rels2);
  const l2 = layoutRelationDiagram({ nodes: r2.nodes, kinds: r2.kinds, blood: r2.blood, otherParentId: r2.otherParentId, sexOf: (id) => sexes2[id],
    halfSideOf: (a, left, right) => path.halfSiblingSide(byChild2, left, right, a, sexes2[a] ?? null) });
  assert.equal(l2.links[0].labelKey, 'rel-half-brother-maternal');
  // Подпись двоюродных и вертикальных стрелок не меняется: признак действует только на стрелку между детьми предка.
  const cousin = relate('me', 'cousin');
  const lc = layoutRelationDiagram({ nodes: cousin.nodes, kinds: cousin.kinds, blood: cousin.blood, otherParentId: cousin.otherParentId, sexOf: (id) => SEX[id], halfSideOf: () => null });
  assert.equal(lc.links[0].labelKey, 'rel-brother');
});

test('раскладка: предельные ветви 10 и 10 — 11 рядов, ширина не растёт, наложений нет', () => {
  const rels = [];
  let l = 'A';
  let r = 'A';
  for (let i = 1; i <= 10; i++) { rels.push(parent(l, 'L' + i)); l = 'L' + i; rels.push(parent(r, 'R' + i)); r = 'R' + i; }
  const entries = [['A', { id: 'A', sex: 'male' }]];
  for (const p of ['L', 'R']) for (let i = 1; i <= 10; i++) entries.push([p + i, { id: p + i, sex: 'female' }]);
  const ppl = new Map(entries);
  const res = relate('L10', 'R10', rels, ppl);
  const layout = layoutRelationDiagram({ nodes: res.nodes, kinds: res.kinds, blood: res.blood, otherParentId: res.otherParentId, sexOf: (id) => ppl.get(id).sex });
  assert.equal(layout.width, 2 * 24 + 2 * 120 + 120);
  assert.equal(layout.height, 2 * 24 + 11 * 96 + 10 * 64);
  assert.equal(layout.peers.length, 9);
  assert.equal(layout.nodes.length, 21);
  noOverlap(layout);
});

test('раскладка: предок — цепочка перевёрнута (предок сверху, стрелки вверх); брак — цепочка сверху вниз', () => {
  const g = relate('me', 'g1');
  const up = layoutRelationDiagram({ nodes: g.nodes, kinds: g.kinds, blood: g.blood, otherParentId: g.otherParentId, sexOf: (id) => SEX[id] });
  assert.equal(up.shape, 'chain');
  assert.equal(up.width, 2 * 24 + 120);
  assert.equal(up.nodes[0].id, 'g1');
  assert.equal(up.nodes[0].role, 'to');
  assert.equal(up.nodes[up.nodes.length - 1].id, 'me');
  assert.ok(up.links.every((l) => l.arrow.dir === 'up'));
  assert.deepEqual(up.links.map((l) => l.labelKey), ['rel-father', 'rel-father']);

  // Путь с браком читается слева направо: жена на одном ряду с человеком 1, её отец над ней.
  const wf = relate('me', 'wf');
  const seg = layoutRelationDiagram({ nodes: wf.nodes, kinds: wf.kinds, blood: wf.blood, otherParentId: wf.otherParentId, sexOf: (id) => SEX[id] });
  assert.equal(seg.shape, 'segments');
  assert.equal(seg.nodes.find((n) => n.id === 'me').x, 24);
  assert.deepEqual(seg.links.map((l) => l.labelKey).sort(), ['rel-father', 'rel-wife']);
  assert.equal(seg.height, 2 * 24 + 2 * 96 + 64);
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
  assert.equal(layout.height, 24 * 2 + n * 96 + (n - 1) * 64);
  const ys = layout.nodes.map((x) => x.y);
  assert.equal(new Set(ys).size, n);
});

const card = (over = {}) => ({ name: 'Иван Петров', years: '1911 – 1971', masked: false, crop: { offsetX: 50, offsetY: 50, scale: 100 }, ...over });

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
  const hidden = buildDiagramSvg(layout, () => card({ masked: true, name: '<Скрыто> Мюллер', avatarHref: '/secret.png' }), (k) => k);
  assert.ok(!hidden.includes('secret.png'), 'у скрытого фото не рисуется');
  assert.ok(!hidden.includes('<image'), 'у скрытого вместо фото силуэт');
  assert.ok(hidden.includes('fill-opacity="0.45"'), 'силуэт человечка в кружке');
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
  assert.deepEqual(wrapName('Александр Константинович Рейтенбах'), ['Александр', 'Константинови…']);
  assert.deepEqual(wrapName('Ab'.repeat(40)), ['Ab'.repeat(6) + 'A…']);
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

test('подключение: вид в хранилище, ветка в App, чтение ?view=, пункт меню, значка на панели больше нет', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const store = read('../src/shared/model/treeStore.ts');
  assert.match(store, /'ancestors' \| 'dna' \| 'relationships'/);
  assert.match(store, /openRelationships:/);
  assert.match(store, /view: 'relationships'[\s\S]{0,120}drawerOpen: false/);
  const toolbar = read('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx');
  assert.doesNotMatch(toolbar, /toolbar\.relationships|openRelationships/, 'кнопка перенесена в меню сайта');
  const app = read('../src/app/App.tsx');
  assert.match(app, /view === 'relationships' \? \(\s*<RelationshipsPage/);
  assert.match(app, /startView === 'relationships'\) openRelationships\(null\)/);
  assert.match(read('../src/main.tsx'), /readViewFromLocation\(window\.location\.search\)/);
  const menu = read('../../web/menu.js');
  assert.match(menu, /\{ id: 'relationships', href: '\/tree\/\?view=relationships', labels: \{ ru: 'Отношения', de: 'Beziehungen', en: 'Relationships' \} \}/);
  assert.ok(menu.indexOf("id: 'my-tree'") < menu.indexOf("id: 'relationships'") && menu.indexOf("id: 'relationships'") < menu.indexOf("id: 'persons'"), 'между «Моё древо» и «Список персон»');
  const main = read('../../web/src/main.jsx');
  assert.doesNotMatch(main, /KinshipView/, 'старое «Родство» удалено');
  assert.match(main, /section === 'kinship'\) \{ window\.location\.replace\('\/tree\/\?view=relationships'\)/);
  // Ссылка на menu.js с новой меткой во всех трёх страницах: иначе у браузеров останется старое меню.
  for (const page of ['../../web/index.html', '../../web/app.html', '../index.html']) assert.match(read(page), /\/menu\.js\?v=20261122a/, page);
});

test('адрес: ?view=relationships читается по белому списку; параметр убирается, остальные остаются', async () => {
  const { readViewFromLocation, searchWithoutView, readPersonIdFromLocation } = await import('../src/shared/api/locationParams.ts');
  assert.equal(readViewFromLocation('?view=relationships'), 'relationships');
  assert.equal(readViewFromLocation('?person=x&view=relationships&a=1'), 'relationships');
  assert.equal(readViewFromLocation('?view=relationshipsX'), null);
  assert.equal(readViewFromLocation('?view=dna'), null);
  assert.equal(readViewFromLocation(''), null);
  assert.equal(searchWithoutView('?view=relationships'), '');
  assert.equal(searchWithoutView('?person=abc&view=relationships&a=1'), '?person=abc&a=1');
  assert.equal(searchWithoutView('?a=1'), '?a=1');
  assert.equal(searchWithoutView(''), '');
  assert.equal(readPersonIdFromLocation('?person=123e4567-e89b-12d3-a456-426614174000&view=relationships'), '123e4567-e89b-12d3-a456-426614174000');
});

test('подпись между колонками: степень двоюродности на трёх языках до предела', () => {
  assert.equal(words.peersWord('ru', 1), 'Двоюродные родственники');
  assert.equal(words.peersWord('ru', 2), 'Троюродные родственники');
  assert.equal(words.peersWord('ru', 9), 'Десятиюродные родственники');
  assert.equal(words.peersWord('en', 1), 'First cousins');
  assert.equal(words.peersWord('en', 2), 'Second cousins');
  assert.equal(words.peersWord('en', 3), '3rd cousins');
  assert.equal(words.peersWord('de', 1), 'Cousins ersten Grades');
  assert.equal(words.peersWord('de', 2), 'Cousins zweiten Grades');
  assert.equal(words.peersWord('de', 5), 'Cousins 5. Grades');
  assert.equal(words.peersWord('xx', 4), 'Cousins 4. Grades', 'неизвестный язык — немецкий');
  assert.equal(words.peersWord('ru', 0), 'Двоюродные родственники', 'ниже границы — двоюродные');
  assert.equal(words.peersWord('ru', 99), 'Десятиюродные родственники', 'выше границы — предел');
  for (const lang of ['en', 'de']) for (let n = 1; n <= 9; n++) assert.doesNotMatch(words.peersWord(lang, n), /[А-Яа-яЁё]/);
});

test('SVG: стрелка вправо, подпись у линии разрывает её фоном, подпись между колонками в две строки', () => {
  const layout = layoutOf(relate('me', 'cousin'));
  const svg = buildDiagramSvg(layout, () => card(), (k) => k, {}, (n) => 'Двоюродные родственники' + n);
  assert.match(svg, /<polygon points="255,\d+ 255,\d+ 264,\d+"/, 'острие стрелки у левого края правой карточки');
  assert.ok(svg.includes('>rel-father<'));
  assert.ok(svg.includes('text-anchor="middle"'));
  assert.ok(svg.includes('fill="#0d2438"/><text'), 'под подписью на вертикали — прямоугольник цвета фона страницы');
  assert.ok(svg.includes('>Двоюродные<') && svg.includes('>родственники1<'), 'подпись между колонками разбита по словам');
  // Без подписи между колонками (по умолчанию) текст не пишется.
  assert.ok(!buildDiagramSvg(layout, () => card(), (k) => k).includes('родственники'));
  // Скобка — три линии без стрелок: путей с дугой ровно два.
  assert.equal((svg.match(/ Q\d+ 152 /g) ?? []).length, 2);
});

test('раскладка: все сочетания глубины 1..10 с общим вторым родителем и без него — карточки уникальны, наложений нет, ширина 408', () => {
  for (let up = 1; up <= 10; up++) {
    for (let down = 1; down <= 10; down++) {
      for (const withSpouse of [false, true]) {
        const rels = [];
        const sexes = { A: 'male', S: 'female' };
        let l = 'A';
        let r = 'A';
        for (let i = 1; i <= up; i++) { rels.push(parent(l, 'L' + i)); sexes['L' + i] = i % 2 ? 'female' : 'male'; l = 'L' + i; }
        for (let i = 1; i <= down; i++) { rels.push(parent(r, 'R' + i)); sexes['R' + i] = i % 2 ? 'male' : 'female'; r = 'R' + i; }
        if (withSpouse) { rels.push(parent('S', 'L1'), parent('S', 'R1')); }
        const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
        const res = relate('L' + up, 'R' + down, rels, ppl);
        assert.equal(res.status, 'found');
        assert.deepEqual([res.blood.up, res.blood.down], [up, down]);
        const layout = layoutRelationDiagram({ nodes: res.nodes, kinds: res.kinds, blood: res.blood, otherParentId: res.otherParentId, sexOf: (id) => ppl.get(id).sex });
        const where = 'up=' + up + ' down=' + down + ' spouse=' + withSpouse;
        assert.equal(layout.shape, 'branches', where);
        assert.equal(layout.width, 2 * 24 + 2 * 120 + 120, where);
        assert.equal(layout.nodes.length, up + down + 1 + (withSpouse ? 1 : 0), where);
        assert.equal(new Set(layout.nodes.map((n) => n.id)).size, layout.nodes.length, where + ': id уникальны');
        assert.equal(layout.height, 2 * 24 + (Math.max(up, down) + 1) * 96 + Math.max(up, down) * 64, where);
        assert.equal(layout.links.length, 1 + (up - 1) + (down - 1), where);
        assert.deepEqual(layout.peers.map((p) => p.degree), Array.from({ length: Math.max(0, Math.min(up, down) - 1) }, (_, i) => i + 1), where);
        for (const n of layout.nodes) assert.ok(n.x >= 24 && n.x + 120 <= layout.width - 24 && n.y >= 24 && n.y + 96 <= layout.height - 24, where + ': карточка в границах схемы');
        if (withSpouse) {
          const top = layout.nodes.filter((n) => n.y === 24).sort((p, q) => p.x - q.x);
          assert.equal(top.length, 2, where);
          assert.equal(ppl.get(top[0].id).sex, 'male', where + ': мужчина слева');
        }
        noOverlap(layout);
      }
    }
  }
});

test('«Человек 1» подставляется, когда люди пришли позже открытия вида (меню, свежая загрузка), и один раз', () => {
  const page = readFileSync(new URL('../src/features/relationships/ui/RelationshipsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /const autoFilled = useRef\(fromId !== null\)/);
  assert.match(page, /if \(autoFilled\.current\) return;[\s\S]{0,260}autoFilled\.current = true;\s*setFromId\(initial\);/);
  assert.match(page, /\}, \[selectedPersonId, rootId, peopleById\]\);/);
  assert.match(page, /onPick=\{\(id\) => \{\s*autoFilled\.current = true;\s*setFromId\(id\);/, 'ручной выбор отключает автозаполнение');
});

// ── Родство через брак и приоритет кровного родства ──────────────────────────
const MSEX = { g1: 'male', g2: 'female', a: 'male', b: 'male', c: 'male', d: 'male', e: 'male', e2: 'female', hy: 'male', hel: 'female', ly: 'female', cor: 'male' };
const mppl = new Map(Object.entries(MSEX).map(([id, sex]) => [id, { id, sex }]));
const baseRels = [
  spouse('g1', 'g2'),
  parent('g1', 'a'), parent('g2', 'a'), parent('g1', 'd'), parent('g2', 'd'),
  parent('a', 'b'), parent('b', 'c'), parent('d', 'e'), parent('d', 'e2'), parent('e', 'hy'),
  spouse('hy', 'hel'), parent('ly', 'hel'), parent('ly', 'cor')
];
const parentsOfRels = (rels) => path.parentsByChild(rels);
const layoutWithParents = (r, rels, ppl, sexMap) => {
  const byChild = parentsOfRels(rels);
  return layoutRelationDiagram({
    nodes: r.nodes, kinds: r.kinds, blood: r.blood, otherParentId: r.otherParentId,
    otherParentOf: (anc, l, rr) => path.sharedSecondParent(byChild, (id) => ppl.has(id), anc, l, rr),
    sexOf: (id) => sexMap[id]
  });
};

test('образец владельца: кровь, супруг, брат супруги — два отрезка, брак стрелкой, родители супруги над ними', () => {
  const r = relate('c', 'cor', baseRels, mppl);
  assert.deepEqual(r.kinds, ['up', 'up', 'up', 'down', 'down', 'down', 'spouse', 'up', 'down']);
  assert.equal(r.blood, null);
  const layout = layoutWithParents(r, baseRels, mppl, MSEX);
  assert.equal(layout.shape, 'segments');
  assert.equal(layout.width, 24 + 360 + 110 + 360 + 24);
  assert.equal(layout.height, 2 * 24 + 4 * 96 + 3 * 64);
  const at = (id) => layout.nodes.find((n) => n.id === id);
  // Первый отрезок: Человек 1 внизу слева, Henry внизу справа, ряд 3 (счёт сверху с нуля).
  assert.deepEqual([at('c').x, at('c').y], [24, 24 + 3 * 160]);
  assert.deepEqual([at('hy').x, at('hy').y], [24 + 120 + 120, 24 + 3 * 160]);
  // Второй отрезок: Helena на том же ряду, что Henry, правее на 110 px; Cornelius правее неё.
  assert.deepEqual([at('hel').x, at('hel').y], [24 + 360 + 110, 24 + 3 * 160]);
  assert.deepEqual([at('cor').x, at('cor').y], [24 + 360 + 110 + 120 + 120, 24 + 3 * 160]);
  // Мать Helena и Cornelius — один родитель: одинокий предок над ними, на ряд выше.
  assert.equal(at('ly').role, 'ancestor');
  assert.equal(at('ly').y, 24 + 2 * 160);
  assert.equal(at('c').role, 'from');
  assert.equal(at('cor').role, 'to');
  assert.equal(at('hy').role, 'between');
  assert.equal(at('hel').role, 'between');
  // Стрелка брака: от правого края Henry к левому краю Helena по центру ряда, подпись «Жена».
  const marriage = layout.links.find((l) => l.labelKey === 'rel-wife');
  assert.equal(marriage.d, 'M384 ' + (24 + 3 * 160 + 48) + ' H494');
  assert.equal(marriage.arrow.dir, 'right');
  // Брат Helena: стрелка между детьми её матери.
  assert.ok(layout.links.some((l) => l.labelKey === 'rel-brother' && l.d === 'M' + (494 + 120) + ' ' + (24 + 3 * 160 + 48) + ' H' + (494 + 240)));
  // Пара предков первого отрезка одна (g1 и g2); у второго отрезка второго родителя нет.
  assert.equal(layout.couples.length, 1);
  assert.deepEqual(layout.couple, layout.couples[0]);
  assert.deepEqual(layout.peers.map((p) => p.degree), [1, 2]);
  assert.equal(new Set(layout.nodes.map((n) => n.id)).size, layout.nodes.length);
  noOverlap(layout);
});

test('жена и её отец: два отрезка, супруга на одном ряду с человеком 1, её отец над ней', () => {
  const rels = [spouse('me', 'w'), parent('wf', 'w')];
  const sexes = { me: 'male', w: 'female', wf: 'male' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const r = relate('me', 'wf', rels, ppl);
  assert.equal(r.key, 'rel-wifes-father');
  const layout = layoutWithParents(r, rels, ppl, sexes);
  assert.equal(layout.shape, 'segments');
  assert.equal(layout.width, 24 + 120 + 110 + 120 + 24);
  assert.equal(layout.height, 2 * 24 + 2 * 96 + 64);
  const at = (id) => layout.nodes.find((n) => n.id === id);
  assert.deepEqual([at('me').x, at('me').y], [24, 24 + 160]);
  assert.deepEqual([at('w').x, at('w').y], [24 + 120 + 110, 24 + 160]);
  assert.deepEqual([at('wf').x, at('wf').y], [24 + 120 + 110, 24]);
  assert.deepEqual(layout.links.map((l) => [l.labelKey, l.arrow.dir]), [['rel-father', 'up'], ['rel-wife', 'right']]);
  noOverlap(layout);
});

test('супруга и до трёх браков в одной строке; четыре брака и больше — прежняя вертикальная цепочка', () => {
  const sexes = { p0: 'male', p1: 'female', p2: 'male', p3: 'female', p4: 'male' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const kinds3 = ['spouse', 'spouse', 'spouse'];
  const three = layoutRelationDiagram({ nodes: ['p0', 'p1', 'p2', 'p3'], kinds: kinds3, blood: null, otherParentId: null, sexOf: (id) => sexes[id] });
  assert.equal(three.shape, 'segments');
  assert.equal(three.width, 24 + 4 * 120 + 3 * 110 + 24);
  assert.equal(three.height, 2 * 24 + 96);
  assert.deepEqual(three.links.map((l) => l.labelKey), ['rel-wife', 'rel-husband', 'rel-wife']);
  assert.equal(new Set(three.nodes.map((n) => n.y)).size, 1, 'все супруги на одном ряду');
  const four = layoutRelationDiagram({ nodes: ['p0', 'p1', 'p2', 'p3', 'p4'], kinds: ['spouse', 'spouse', 'spouse', 'spouse'], blood: null, otherParentId: null, sexOf: (id) => sexes[id] });
  assert.equal(four.shape, 'chain');
  assert.equal(four.width, 2 * 24 + 120);
});

test('отрезок не «вверх, затем вниз» (двое родителей одного ребёнка без брака) — цепочка', () => {
  const sexes = { x: 'male', k: 'male', y: 'female' };
  const layout = layoutRelationDiagram({ nodes: ['x', 'k', 'y'], kinds: ['down', 'up'], blood: null, otherParentId: null, sexOf: (id) => sexes[id] });
  assert.equal(layout.shape, 'chain');
  assert.equal(layout.nodes.length, 3);
});

test('общий родитель отрезка, уже стоящий на схеме, не рисуется второй раз', () => {
  const sexes = { a: 'male', m: 'female', b: 'male', anc: 'male' };
  const nodes = ['a', 'anc', 'b'];
  const layout = layoutRelationDiagram({ nodes, kinds: ['up', 'down'], blood: { up: 1, down: 1 }, otherParentId: 'a', sexOf: (id) => sexes[id] });
  assert.equal(new Set(layout.nodes.map((n) => n.id)).size, layout.nodes.length);
  assert.equal(layout.couples.length, 0);
  assert.equal(layout.nodes.length, 3);
});

test('кровное родство главнее свойства: путь через брак короче, но общий предок есть — показываем кровного', () => {
  const rels = [...baseRels, spouse('b', 'e2')];
  const ppl = mppl;
  // Кратчайший путь b → e идёт через жену-сестру (3 шага), кровный — через деда (4 шага).
  const reach = relationReach(buildRelationEdges(rels), 'b');
  assert.equal(relationPathTo(reach, 'e').kinds.length, 3);
  const r = relate('b', 'e', rels, ppl);
  assert.deepEqual(r.kinds, ['up', 'up', 'down', 'down']);
  assert.deepEqual(r.blood, { up: 2, down: 2 });
  assert.equal(r.key, 'rel-cousin');
  // Без кровного пути остаётся кратчайший (через брак).
  const none = relate('c', 'cor', rels, ppl);
  assert.ok(none.kinds.includes('spouse'));
  assert.equal(none.blood, null);
});

test('кровный путь не дальше десяти поколений: дальше остаётся кратчайший через брак', () => {
  const rels = [];
  const sexes = { F: 'male', T: 'female', M: 'female' };
  // F ← 11 поколений предков, у самого дальнего ребёнок T; F женат на T.
  let child = 'F';
  for (let i = 1; i <= 11; i++) { rels.push(parent('P' + i, child)); sexes['P' + i] = 'male'; child = 'P' + i; }
  rels.push(parent('P11', 'T'), spouse('F', 'T'));
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const byChild = path.parentsByChild(rels);
  assert.equal(path.bloodPathBetween(byChild, 'F', 'T'), null, 'одиннадцать поколений вверх — за пределом');
  const r = relate('F', 'T', rels, ppl);
  assert.deepEqual(r.kinds, ['spouse']);
  // Ровно десять поколений вверх — ещё кровное.
  const ten = [];
  let cur = 'F2';
  for (let i = 1; i <= 10; i++) { ten.push(parent('Q' + i, cur)); cur = 'Q' + i; }
  ten.push(parent('Q10', 'T2'));
  const found = path.bloodPathBetween(path.parentsByChild(ten), 'F2', 'T2');
  assert.equal(found.kinds.length, 11);
  assert.deepEqual(found.kinds.filter((k) => k === 'up').length, 10);
});

test('кровной путь без повторов и без зависания на цикле в данных; равные предки — по порядку связей', () => {
  const cyc = [parent('a', 'b'), parent('b', 'a'), parent('a', 'c')];
  const found = path.bloodPathBetween(path.parentsByChild(cyc), 'b', 'c');
  assert.ok(found);
  assert.equal(new Set(found.nodes).size, found.nodes.length);
  const fam = [parent('f', 'x'), parent('m', 'x'), parent('f', 'y'), parent('m', 'y')];
  assert.deepEqual(path.bloodPathBetween(path.parentsByChild(fam), 'x', 'y').nodes, ['x', 'f', 'y'], 'при равных предках — тот, чья связь раньше');
  assert.equal(path.bloodPathBetween(path.parentsByChild(fam), 'x', 'zzz'), null);
});

test('слово «Родственник по браку: N шагов» — склонение и три языка', () => {
  const ru = (n) => words.marriageWord('ru', n);
  assert.equal(ru(1), 'Родственник по браку: 1 шаг');
  for (const n of [2, 3, 4, 22, 24, 102]) assert.equal(ru(n), `Родственник по браку: ${n} шага`, String(n));
  for (const n of [5, 11, 12, 14, 20, 25, 30, 111, 112]) assert.equal(ru(n), `Родственник по браку: ${n} шагов`, String(n));
  for (const n of [21, 31, 101]) assert.equal(ru(n), `Родственник по браку: ${n} шаг`, String(n));
  assert.equal(words.marriageWord('en', 1), 'Relative by marriage: 1 step');
  assert.equal(words.marriageWord('en', 9), 'Relative by marriage: 9 steps');
  assert.equal(words.marriageWord('de', 1), 'Angeheirateter Verwandter: 1 Schritt');
  assert.equal(words.marriageWord('de', 9), 'Angeheirateter Verwandter: 9 Schritte');
  assert.equal(words.marriageWord('xx', 3), 'Angeheirateter Verwandter: 3 Schritte', 'неизвестный язык — немецкий');
  assert.equal(words.marriageWord('ru', 0), 'Родственник по браку: 1 шаг', 'ниже границы — один шаг');
  for (const lang of ['de', 'en']) assert.doesNotMatch(words.marriageWord(lang, 7), /[А-Яа-яЁё]/);
});

test('SVG: пары предков всех отрезков рисуются, широкая схема на экране не сжимается', () => {
  const rels = [spouse('g1', 'g2'), parent('g1', 'x'), parent('g2', 'x'), parent('g1', 'y'), parent('g2', 'y'), spouse('y', 'z'), parent('p', 'z'), parent('q', 'z'), parent('p', 'u'), parent('q', 'u')];
  const sexes = { g1: 'male', g2: 'female', x: 'male', y: 'male', z: 'female', p: 'male', q: 'female', u: 'male' };
  const ppl = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const r = relate('x', 'u', rels, ppl);
  const layout = layoutWithParents(r, rels, ppl, sexes);
  assert.equal(layout.couples.length, 2, 'две пары предков: g1+g2 и p+q');
  const svg = buildDiagramSvg(layout, () => card(), (k) => k, { keepSize: true });
  assert.match(svg, /style="max-width:none;height:auto/);
  assert.ok(buildDiagramSvg(layout, () => card(), (k) => k).includes('style="max-width:100%;height:auto'));
  assert.equal((svg.match(/<path d="M[\d.]+ [\d.]+ H[\d.]+" stroke/g) ?? []).length, 2, "линия брака у каждой из двух пар");
});

test('SVG: карточка в нашем дизайне — кружок сверху по центру, имя и годы по центру, золотая рамка у выбранных, тёмное поле', () => {
  const layout = layoutOf(relate('me', 'cousin'));
  const first = layout.nodes[0];
  const cx = first.x + 60;
  const svg = buildDiagramSvg(layout, () => card(), (k) => k);
  assert.ok(svg.includes(`<circle cx="${cx}" cy="${first.y + 26}" r="18"`), 'кружок: центр по ширине карточки, 8 px сверху');
  assert.ok(svg.includes(`<text x="${cx}" y="${first.y + 60}" text-anchor="middle"`), 'имя по центру, первая строка на 60');
  assert.ok(svg.includes(`<text x="${cx}" y="${first.y + 77}" text-anchor="middle"`), 'годы под одной строкой имени');
  assert.ok(
    svg.includes(`<rect x="${first.x}" y="${first.y}" width="120" height="96" rx="8" fill="#ffffff" fill-opacity="0.05" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1"/>`),
    'предок: карточка как в нашем дереве (белый 5 %, рамка белый 12 %)'
  );
  const end = layout.nodes.find((n) => n.role === 'from');
  assert.ok(
    svg.includes(`<rect x="${end.x}" y="${end.y}" width="120" height="96" rx="8" fill="#ffffff" fill-opacity="0.05" stroke="#d9a441" stroke-opacity="1" stroke-width="2"/>`),
    'выбранный человек: золотая рамка'
  );
  assert.ok(!svg.includes('rx="12"'), 'на экране своего поля у схемы нет: она лежит на фоне страницы');
  const titledSvg = buildDiagramSvg(layout, () => card(), (k) => k, { title: 'Заголовок' });
  assert.ok(titledSvg.includes('rx="12" fill="#10202e"/>'), 'в файле и печати поле схемы тёмное');
  assert.ok(svg.includes('display:block;margin:0 auto"'), 'схема стоит по центру');
  assert.ok(!svg.includes('#c2410c') && !svg.includes('#f1f1f1'), 'оранжевого и светло-серого нет');
  // Две строки имени: годы ниже на шаг строки.
  const long = buildDiagramSvg(layout, () => card({ name: 'Александр Константинович Рябов' }), (k) => k);
  assert.ok(long.includes(`<text x="${cx}" y="${first.y + 73}" text-anchor="middle"`), 'вторая строка имени ниже на шаг 13');
  assert.ok(long.includes(`<text x="${cx}" y="${first.y + 90}" text-anchor="middle"`), 'годы под двумя строками имени');
  // Без лет строки лет нет.
  const noYears = buildDiagramSvg(layout, () => card({ years: '' }), (k) => k);
  assert.ok(!noYears.includes(`y="${first.y + 77}"`));
});

test('SVG: с фото — фотография в кружке; без фото — кружок с человечком, инициалов нет; живой или умерший не важно', () => {
  const layout = layoutOf(relate('me', 'cousin'));
  const withPhoto = buildDiagramSvg(layout, () => card({ avatarHref: '/api/trees/t/documents/d/thumbnail' }), (k) => k);
  assert.equal((withPhoto.match(/<image /g) ?? []).length, layout.nodes.length, 'у каждого с фото — картинка');
  assert.ok(!withPhoto.includes('fill-opacity="0.45"'), 'при фото силуэта нет');
  const none = buildDiagramSvg(layout, () => card(), (k) => k);
  assert.equal((none.match(/<image /g) ?? []).length, 0);
  assert.equal((none.match(/fill-opacity="0.45"/g) ?? []).length, layout.nodes.length, 'у каждого без фото — силуэт');
  assert.equal((none.match(/<clipPath /g) ?? []).length, layout.nodes.length, 'свой clipPath у каждого кружка');
  assert.ok(!none.includes('>ИП<') && !none.includes('>?<'), 'инициалов в кружке нет');
  // Имя и годы остаются на каждой карточке без фото: по ним узнают человека.
  assert.ok(none.includes('>Иван Петров<') && none.includes('>1911 – 1971<'));
  // Скрытый сервером: фото не рисуется даже если адрес пришёл, вместо него силуэт.
  const hidden = buildDiagramSvg(layout, () => card({ masked: true, avatarHref: '/secret.png' }), (k) => k);
  assert.ok(!hidden.includes('<image') && !hidden.includes('secret.png'));
});

test('кружок «…» и меню — отдельный слой страницы: в строку схемы для файла и печати не входят', () => {
  const layout = layoutOf(relate('me', 'cousin'));
  const svg = buildDiagramSvg(layout, () => card(), (k) => k, { title: 'T', resolveHref: (h) => h });
  assert.ok(!svg.includes('data-card-dots') && !svg.includes('role="menu"') && !svg.includes('rel.menu'));
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const view = read('../src/features/relationships/ui/DiagramView.tsx');
  assert.match(view, /createPortal\(/, 'меню выводится порталом, а не внутри прокручиваемого контейнера');
  assert.match(view, /if \(entry\.masked\) return null;/, 'у скрытого сервером кружка нет');
  assert.match(view, /document\.addEventListener\('keydown', onKey, true\)/, 'Escape закрывает только меню');
  assert.match(view, /event\.stopPropagation\(\)/);
  assert.match(view, /\[@media\(hover:none\)\]:opacity-100/, 'на сенсорном экране кружок виден всегда');
  assert.match(view, /aria-haspopup="menu"/);
  assert.match(view, /target="_blank"/);
  assert.match(view, /rel="noopener noreferrer"/);
  const page = read('../src/features/relationships/ui/RelationshipsPage.tsx');
  // Экспорт собирается отдельным вызовом и не знает про DiagramView.
  assert.doesNotMatch(page.slice(page.indexOf('buildExportSvg'), page.indexOf('const onDownload')), /DiagramView|data-card-dots/);
});

test('меню карточки: три пункта, дерево и профиль — действия App, «Исследовать персону» — ссылка на поиск', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const app = read('../src/app/App.tsx');
  assert.match(app, /onOpenTree=\{\(id\) => \{\s*setView\('canvas'\);\s*focusPerson\(id\);\s*\}\}/);
  assert.match(app, /onOpenProfile=\{openDrawer\}/);
  assert.match(app, /onOpenPerson=\{handleSelectFromList\}/, 'щелчок по карточке остаётся прежним');
  const view = read('../src/features/relationships/ui/DiagramView.tsx');
  assert.match(view, /rel\.menu\.tree/);
  assert.match(view, /rel\.menu\.profile/);
  assert.match(view, /rel\.menu\.research/);
  assert.match(view, /menuEntry\.researchHref \? \[/, 'пункта нет, если искать нечего');
});

test('ссылка «Исследовать персону»: поля человека, родные, годы; скрытый сервером — без ссылки', async () => {
  const link = await import('../src/features/relationships/model/researchLink.ts');
  const mk = (id, over = {}) => ({ id, sex: 'male', givenName: '', surname: '', fullName: '', avatar: {}, ...over });
  const me = mk('me', { givenName: 'Peter', surname: 'Martens', fullName: 'Peter Martens', birthDate: '27.08.1911', birthPlace: 'Chortitza', deathDate: 'ABT 1971', deathPlace: 'Canada' });
  const people = new Map([
    ['me', me],
    ['f', mk('f', { fullName: 'Heinrich Martens' })],
    ['m', mk('m', { sex: 'female', fullName: 'Anna Wiebe' })],
    ['w', mk('w', { sex: 'female', fullName: 'Maria Klassen' })],
    ['x', mk('x', { sex: 'female', fullName: 'Скрытая', privacyMasked: true })]
  ]);
  const rels = [parent('f', 'me'), parent('m', 'me'), spouse('me', 'x'), spouse('w', 'me')];
  const href = link.researchHref(me, people, rels);
  assert.ok(href.startsWith('/search?'));
  const q = new URLSearchParams(href.slice('/search?'.length));
  assert.equal(q.get('firstName'), 'Peter');
  assert.equal(q.get('lastName'), 'Martens');
  assert.equal(q.get('birthYear'), '1911');
  assert.equal(q.get('birthPlace'), 'Chortitza');
  assert.equal(q.get('deathYear'), '1971');
  assert.equal(q.get('deathPlace'), 'Canada');
  assert.equal(q.get('fatherName'), 'Heinrich Martens');
  assert.equal(q.get('motherName'), 'Anna Wiebe');
  assert.equal(q.get('spouseName'), 'Maria Klassen', 'скрытая супруга пропускается, берётся следующая');
  assert.equal(q.get('gender'), null, 'пол в поиск не передаётся: в форме поиска такого поля нет');
  // Скрытый сервером человек — без ссылки; у человека без полей ссылки нет.
  assert.equal(link.researchHref({ ...me, privacyMasked: true }, people, rels), null);
  assert.equal(link.researchHref(mk('empty'), people, []), null);
  // Годы: только четыре цифры в пределах 1400–2100.
  assert.equal(link.yearOf('27.08.1966'), '1966');
  assert.equal(link.yearOf('1399'), '');
  assert.equal(link.yearOf('12345'), '');
  assert.equal(link.yearOf(undefined), '');
  // Спецзнаки в именах кодируются в адресе, подмены поля нет.
  const odd = mk('odd', { givenName: 'A&lastName=Evil', surname: 'B' });
  const oddQ = new URLSearchParams(link.researchHref(odd, people, []).slice('/search?'.length));
  assert.equal(oddQ.get('firstName'), 'A&lastName=Evil');
  assert.equal(oddQ.get('lastName'), 'B');
});

test('слова интерфейса меню и шапки есть во всех трёх языках, без пустых значений', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const lang of ['ru', 'en', 'de']) {
    const dict = read('../src/shared/i18n/' + lang + '.ts');
    for (const key of ['rel.detailsLabel', 'rel.kinship', 'rel.kinshipPair', 'rel.headlinePair', 'rel.backToMe', 'rel.menu.open', 'rel.menu.tree', 'rel.menu.profile', 'rel.menu.research']) {
      assert.ok(dict.includes("'" + key + "': '") && !dict.includes("'" + key + "': ''"), lang + ' ' + key);
    }
  }
});

test('на странице нет русских строк вне комментариев (всё через t())', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const file of ['../src/features/relationships/ui/RelationshipsPage.tsx', '../src/features/relationships/lib/exportDiagram.ts', '../src/features/relationships/model/diagramSvg.ts', '../src/features/relationships/model/diagramLayout.ts']) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, /[А-Яа-яЁё]/, file);
  }
});

test('годы на карточке: живому — год рождения, умершему — рождение и смерть, скрытому — ничего; дата не превращается в Date', () => {
  const { cardYears } = svgMod;
  assert.equal(cardYears('27.08.1966', undefined, false), '1966', 'живой: только год рождения');
  assert.equal(cardYears('12.05.1939', '09.01.2024', false), '1939 – 2024', 'умерший: рождение и смерть');
  assert.equal(cardYears('ABT 1911', 'BEF 1971', false), '1911 – 1971', 'неточные даты: год берётся из строки');
  assert.equal(cardYears(undefined, '5 мар 2017', false), '† 2017', 'смерть без рождения');
  assert.equal(cardYears(undefined, undefined, false), '', 'дат нет — строки нет');
  assert.equal(cardYears('1939', '2024', true), '', 'скрытый сервером — без лет');
});
