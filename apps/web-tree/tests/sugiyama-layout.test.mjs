// Проверка раскладки на настоящем коде: модуль компилируется во временный
// каталог тем компилятором, что уже есть в зависимостях пакета, и запускается.
//
// Проверяется геометрия, а не только порядок: слои поколений, положение союза
// между супругами, родительская пара над своими детьми, несколько браков
// вокруг одного человека, неполная семья и данные с циклом.
//
// Запуск: node --test apps/web-tree/tests/sugiyama-layout.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-layout-'));
mkdirSync(join(outDir, 'graph'), { recursive: true });
mkdirSync(join(outDir, 'person'), { recursive: true });

function compile(sourceUrl, targetPath, rewrites) {
  const source = readFileSync(sourceUrl, 'utf8');
  let js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText;
  for (const [from, to] of rewrites) js = js.split(from).join(to);
  writeFileSync(join(outDir, targetPath), js);
}

const src = (path) => new URL(`../src/${path}`, import.meta.url);

compile(src('entities/family-graph/model/types.ts'), 'graph/types.js', []);
compile(src('entities/family-graph/model/buildTreeGraph.ts'), 'graph/buildTreeGraph.js', [
  ["from './types'", "from './types.js'"]
]);
// Размеры карточки живут в настройках показа: раскладка берёт их оттуда,
// поэтому в тесте компилируется и этот модуль, а псевдоним «@» заменяется
// относительным путём.
compile(src('entities/person/model/displaySettings.ts'), 'person/displaySettings.js', []);
compile(src('widgets/tree-canvas/model/sugiyamaLayout.ts'), 'sugiyamaLayout.js', [
  ["from '@/entities/person/model/displaySettings'", "from './person/displaySettings.js'"]
]);

const { buildTreeGraph } = await import(`file://${join(outDir, 'graph/buildTreeGraph.js')}`);
const { calculateLayout, NODE_WIDTH, LAYER_SPACING, NODE_HEIGHT } = await import(
  `file://${join(outDir, 'sugiyamaLayout.js')}`
);
const { CARD_METRICS } = await import(`file://${join(outDir, 'person/displaySettings.js')}`);

function person(id, birthDate) {
  return {
    id,
    treeId: 'tree',
    givenName: id,
    surname: '',
    fullName: id,
    sex: 'unknown',
    livingStatus: 'unknown',
    privacyStatus: 'private',
    birthDate,
    avatar: { offsetX: 0, offsetY: 0, scale: 1 },
    createdAt: '2026-01-01'
  };
}

function link(id, from, to, type, extra = {}) {
  return { id, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01', ...extra };
}

/** Строит граф и раскладывает его — как это будет делать экран древа. */
function layoutOf(people, relationships, metrics, centreId = null) {
  const graph = buildTreeGraph(people, relationships);
  const nodes = [...graph.persons.values(), ...graph.unions.values()];
  const result = metrics === undefined
    ? calculateLayout(nodes, graph.edges, undefined, undefined, centreId)
    : calculateLayout(nodes, graph.edges, metrics, undefined, centreId);
  const byId = new Map(result.nodes.map((entry) => [entry.id, entry]));
  return { graph, result, byId };
}

function unionIdOf(graph, partners) {
  const key = [...partners].sort().join('+');
  return [...graph.unions.values()].find((union) => [...union.partners].sort().join('+') === key)?.id;
}

test('поколения идут строго друг под другом', () => {
  const people = ['op', 'om', 'son', 'kid'].map((id) => person(id));
  const { byId } = layoutOf(people, [
    link('m1', 'op', 'om', 'spouse'),
    link('p1', 'op', 'son', 'parent'),
    link('p2', 'om', 'son', 'parent'),
    link('p3', 'son', 'kid', 'parent')
  ]);

  assert.equal(byId.get('op').layer, 0);
  assert.equal(byId.get('om').layer, 0);
  assert.equal(byId.get('son').layer, 1);
  assert.equal(byId.get('kid').layer, 2);

  const step = NODE_HEIGHT + LAYER_SPACING;
  assert.equal(byId.get('son').position.y - byId.get('op').position.y, step);
  assert.equal(byId.get('kid').position.y - byId.get('son').position.y, step);
});

test('союз лежит на уровне супругов и ровно между ними', () => {
  const { graph, byId } = layoutOf(['f', 'm'].map((id) => person(id)), [link('m1', 'f', 'm', 'spouse')]);
  const unionId = unionIdOf(graph, ['f', 'm']);

  const union = byId.get(unionId);
  const father = byId.get('f');
  const mother = byId.get('m');

  assert.equal(union.layer, father.layer, 'союз должен быть на слое супругов');
  assert.equal(union.position.y, father.position.y);
  assert.ok(
    Math.abs(union.position.x - (father.position.x + mother.position.x) / 2) < 0.5,
    'союз должен стоять посередине между супругами'
  );
});

test('родительская пара стоит над своими детьми', () => {
  const people = ['f', 'm', 'c1', 'c2', 'c3'].map((id, position) => person(id, `${1970 + position}`));
  const { graph, byId } = layoutOf(people, [
    link('m1', 'f', 'm', 'spouse'),
    link('p1', 'f', 'c1', 'parent'),
    link('p2', 'm', 'c1', 'parent'),
    link('p3', 'f', 'c2', 'parent'),
    link('p4', 'm', 'c2', 'parent'),
    link('p5', 'f', 'c3', 'parent'),
    link('p6', 'm', 'c3', 'parent')
  ]);

  const unionX = byId.get(unionIdOf(graph, ['f', 'm'])).position.x;
  const childXs = ['c1', 'c2', 'c3'].map((id) => byId.get(id).position.x);
  const middle = (Math.min(...childXs) + Math.max(...childXs)) / 2;

  assert.ok(
    Math.abs(unionX - middle) < NODE_WIDTH / 2,
    `союз (${unionX}) должен стоять над серединой детей (${middle})`
  );
});

test('дети одной пары идут подряд, дети разных браков не перемешиваются', () => {
  const people = ['man', 'w1', 'w2', 'a1', 'a2', 'b1', 'b2'].map((id) => person(id));
  const { byId } = layoutOf(people, [
    link('m1', 'man', 'w1', 'spouse', { marriageDate: '1960-01-01' }),
    link('m2', 'man', 'w2', 'spouse', { marriageDate: '1975-01-01' }),
    link('p1', 'man', 'a1', 'parent'),
    link('p2', 'w1', 'a1', 'parent'),
    link('p3', 'man', 'a2', 'parent'),
    link('p4', 'w1', 'a2', 'parent'),
    link('p5', 'man', 'b1', 'parent'),
    link('p6', 'w2', 'b1', 'parent'),
    link('p7', 'man', 'b2', 'parent'),
    link('p8', 'w2', 'b2', 'parent')
  ]);

  const first = ['a1', 'a2'].map((id) => byId.get(id).position.x);
  const second = ['b1', 'b2'].map((id) => byId.get(id).position.x);

  assert.ok(
    Math.max(...first) < Math.min(...second) || Math.max(...second) < Math.min(...first),
    `дети двух браков должны идти двумя группами: ${first} и ${second}`
  );
});

// С 09.10 (решение владельца, образец MyHeritage) человек с несколькими
// браками стоит с краю, супруги — подряд с одной стороны в порядке браков.
// До 09.10 человек стоял посередине, ранние браки слева, поздние справа.
test('при двух браках супруги стоят подряд с одной стороны, в порядке браков', () => {
  const people = ['man', 'w1', 'w2'].map((id) => person(id));
  const { graph, byId } = layoutOf(people, [
    link('m1', 'man', 'w1', 'spouse', { marriageDate: '1960-01-01' }),
    link('m2', 'man', 'w2', 'spouse', { marriageDate: '1975-01-01' })
  ]);

  const manX = byId.get('man').position.x;
  const w1 = byId.get('w1').position.x;
  const w2 = byId.get('w2').position.x;
  const u1 = byId.get(unionIdOf(graph, ['man', 'w1'])).position.x;
  const u2 = byId.get(unionIdOf(graph, ['man', 'w2'])).position.x;

  assert.ok(manX < w1 && w1 < w2, `порядок: человек, первая жена, вторая: ${manX}, ${w1}, ${w2}`);
  assert.ok(manX < u1 && u1 < w1 && w1 < u2 && u2 < w2, `кольца — в просветах: ${u1}, ${u2}`);
});

test('неполная семья: союз стоит ровно под единственным родителем', () => {
  // Раньше союз смещался вбок, чтобы видимое кольцо не легло на карточку.
  // С 19.09 у неполной семьи кольца нет вовсе — в виджете на главной линия
  // к детям идёт прямо от нижнего края карточки одинокого родителя. Значит
  // и союзу смещаться незачем: он стоит под родителем, а его точка выхода
  // опущена к низу карточки (`useFamilyTree`).
  const { graph, byId } = layoutOf(['mother', 'kid'].map((id) => person(id)), [
    link('p1', 'mother', 'kid', 'parent')
  ]);

  const unionId = unionIdOf(graph, ['mother']);
  const union = byId.get(unionId);
  const mother = byId.get('mother');
  const kid = byId.get('kid');

  assert.equal(union.position.x, mother.position.x, 'союз стоит под родителем');
  assert.equal(union.layer, mother.layer);
  assert.equal(kid.layer, mother.layer + 1, 'ребёнок идёт слоем ниже');
});

test('цикл в данных не приводит к зависанию и не ломает слои', () => {
  const people = ['a', 'b', 'c'].map((id) => person(id));
  const { result, byId } = layoutOf(people, [
    link('p1', 'a', 'b', 'parent'),
    link('p2', 'b', 'c', 'parent'),
    link('p3', 'c', 'a', 'parent')
  ]);

  assert.equal(result.nodes.length, byId.size, 'все узлы получили координаты');
  result.nodes.forEach((entry) => {
    assert.ok(Number.isFinite(entry.position.x), `${entry.id}: x не число`);
    assert.ok(Number.isFinite(entry.position.y), `${entry.id}: y не число`);
    assert.ok(entry.layer >= 0 && entry.layer < 100, `${entry.id}: слой вне разумных границ`);
  });
});

test('карточки одного слоя не накладываются друг на друга', () => {
  const people = ['f', 'm', 'c1', 'c2', 'c3', 'c4'].map((id, position) => person(id, `${1960 + position}`));
  const relationships = [link('m1', 'f', 'm', 'spouse')];
  ['c1', 'c2', 'c3', 'c4'].forEach((childId, position) => {
    relationships.push(link(`pf${position}`, 'f', childId, 'parent'));
    relationships.push(link(`pm${position}`, 'm', childId, 'parent'));
  });

  const { result } = layoutOf(people, relationships);
  const byLayer = new Map();
  result.nodes.forEach((entry) => {
    if (!byLayer.has(entry.layer)) byLayer.set(entry.layer, []);
    byLayer.get(entry.layer).push(entry);
  });

  for (const entries of byLayer.values()) {
    const sorted = [...entries].sort((left, right) => left.position.x - right.position.x);
    for (let i = 1; i < sorted.length; i += 1) {
      const previous = sorted[i - 1];
      const current = sorted[i];
      const half = (previous.node.kind === 'person' ? NODE_WIDTH : 24) / 2 + (current.node.kind === 'person' ? NODE_WIDTH : 24) / 2;
      assert.ok(
        current.position.x - previous.position.x >= half,
        `${previous.id} и ${current.id} накладываются`
      );
    }
  }
});

test('раскладка детерминирована: порядок входных данных ничего не меняет', () => {
  const people = ['f', 'm', 'c1', 'c2'].map((id, position) => person(id, `${1980 + position}`));
  const relationships = [
    link('m1', 'f', 'm', 'spouse'),
    link('p1', 'f', 'c1', 'parent'),
    link('p2', 'm', 'c1', 'parent'),
    link('p3', 'f', 'c2', 'parent'),
    link('p4', 'm', 'c2', 'parent')
  ];

  const straight = layoutOf(people, relationships).result;
  const reversed = layoutOf([...people].reverse(), [...relationships].reverse()).result;

  assert.deepEqual(
    reversed.nodes.map((entry) => [entry.id, entry.layer, entry.position.x, entry.position.y]),
    straight.nodes.map((entry) => [entry.id, entry.layer, entry.position.x, entry.position.y])
  );
});

test('пустой граф не ломает расчёт', () => {
  const result = calculateLayout([], []);
  assert.deepEqual(result.nodes, []);
  assert.equal(result.width, 0);
  assert.equal(result.height, 0);
});

// ── Размеры карточки (2Б) ─────────────────────────────────────────────────
// Раскладка не знает про шаблоны: ей передают размеры. Круглая карточка вдвое
// уже стандартной, и дерево из неё обязано стать вдвое плотнее — иначе вид
// «как в виджете на главной» не получится, сколько ни меняй саму карточку.

test('круглый шаблон сжимает дерево по горизонтали', () => {
  const people = ['a', 'b', 'c', 'd', 'e'].map((id) => person(id));
  const links = [
    link('m1', 'a', 'b', 'spouse'),
    link('p1', 'a', 'c', 'parent'),
    link('p2', 'b', 'c', 'parent'),
    link('p3', 'a', 'd', 'parent'),
    link('p4', 'b', 'd', 'parent'),
    link('p5', 'a', 'e', 'parent'),
    link('p6', 'b', 'e', 'parent')
  ];

  const standard = layoutOf(people, links, CARD_METRICS.standard);
  const round = layoutOf(people, links, CARD_METRICS.round);

  assert.ok(
    round.result.width < standard.result.width,
    `круглое дерево должно быть уже: ${round.result.width} против ${standard.result.width}`
  );

  // Соседние дети расходятся ровно на свою ширину плюс просвет, а не на
  // фиксированное число: иначе круглые карточки стояли бы с дырами.
  const gapOf = (layout) => {
    const kids = ['c', 'd', 'e'].map((id) => layout.byId.get(id).position.x).sort((l, r) => l - r);
    return kids[1] - kids[0];
  };
  assert.ok(
    gapOf(round) < gapOf(standard),
    `просвет между детьми должен уменьшиться: ${gapOf(round)} против ${gapOf(standard)}`
  );
});

test('высота слоя считается от высоты карточки', () => {
  const people = ['parent', 'child'].map((id) => person(id));
  const links = [link('p1', 'parent', 'child', 'parent')];

  const compact = layoutOf(people, links, CARD_METRICS.compact);
  const detailed = layoutOf(people, links, CARD_METRICS.detailed);

  const stepOf = (layout) => layout.byId.get('child').position.y - layout.byId.get('parent').position.y;
  assert.equal(stepOf(compact), CARD_METRICS.compact.height + LAYER_SPACING);
  assert.equal(stepOf(detailed), CARD_METRICS.detailed.height + LAYER_SPACING);
});

test('без размеров раскладка берёт стандартный шаблон', () => {
  const people = ['parent', 'child'].map((id) => person(id));
  const links = [link('p1', 'parent', 'child', 'parent')];

  const byDefault = layoutOf(people, links);
  const explicit = layoutOf(people, links, CARD_METRICS.standard);

  assert.equal(byDefault.result.width, explicit.result.width);
  assert.equal(byDefault.result.height, explicit.result.height);
  assert.equal(CARD_METRICS.standard.width, NODE_WIDTH);
  assert.equal(CARD_METRICS.standard.height, NODE_HEIGHT);
});

// Снимок владельца 19.09: жена без родителей в дереве стояла в самом верхнем
// ряду, а к мужу в третьем поколении шла длинная вертикаль. Супруги обязаны
// стоять в одном ряду с кольцом, а их дети — рядом под ними.
test('супруг без родителей в дереве встаёт в ряд к партнёру, а не в верхний', () => {
  const { graph, byId } = layoutOf(
    ['gf', 'gm', 'father', 'mother', 'son', 'wife', 'child'].map((id) => person(id)),
    [
      link('gf-f', 'gf', 'father', 'parent'),
      link('gm-f', 'gm', 'father', 'parent'),
      link('g', 'gf', 'gm', 'spouse'),
      link('f-s', 'father', 'son', 'parent'),
      link('m-s', 'mother', 'son', 'parent'),
      link('p', 'father', 'mother', 'spouse'),
      link('s-w', 'son', 'wife', 'spouse'),
      link('s-c', 'son', 'child', 'parent'),
      link('w-c', 'wife', 'child', 'parent')
    ]
  );

  assert.equal(byId.get('mother').layer, byId.get('father').layer, 'мать — в ряду отца');
  assert.equal(byId.get('wife').layer, byId.get('son').layer, 'жена — в ряду мужа');
  assert.equal(byId.get('child').layer, byId.get('son').layer + 1, 'ребёнок — рядом под родителями');
  const union = byId.get(unionIdOf(graph, ['son', 'wife']));
  assert.equal(union.layer, byId.get('son').layer, 'кольцо — в ряду супругов');
  assert.ok(
    Math.abs(union.position.x - (byId.get('son').position.x + byId.get('wife').position.x) / 2) < 0.5,
    'кольцо — между супругами, а не поверх карточки одного из них'
  );
});

// Снимок владельца 19.09: дед с единственной линией ушёл в левый угол, дети
// трёх братьев слились в одну шеренгу. Родитель обязан стоять над серединой
// своих детей, блок братьев — симметрично под кольцом, а между чужими
// семьями просвет заметно больше, чем между братьями.
test('семьи разделены: родитель над детьми, между семьями просвет шире', () => {
  const ids = ['gf', 'f', 'a', 'b', 'c', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2'];
  const { byId } = layoutOf(
    ids.map((id) => person(id)),
    [
      link('gf-f', 'gf', 'f', 'parent'),
      link('f-a', 'f', 'a', 'parent'),
      link('f-b', 'f', 'b', 'parent'),
      link('f-c', 'f', 'c', 'parent'),
      link('a-a1', 'a', 'a1', 'parent'),
      link('a-a2', 'a', 'a2', 'parent'),
      link('b-b1', 'b', 'b1', 'parent'),
      link('b-b2', 'b', 'b2', 'parent'),
      link('c-c1', 'c', 'c1', 'parent'),
      link('c-c2', 'c', 'c2', 'parent')
    ]
  );
  const x = (id) => byId.get(id).position.x;

  for (const [parent, kids] of [['a', ['a1', 'a2']], ['b', ['b1', 'b2']], ['c', ['c1', 'c2']], ['f', ['a', 'b', 'c']]]) {
    const middle = kids.reduce((sum, id) => sum + x(id), 0) / kids.length;
    assert.ok(Math.abs(x(parent) - middle) < 1, `${parent} должен стоять над серединой детей (${x(parent)} vs ${middle})`);
  }
  assert.ok(Math.abs(x('gf') - x('f')) < 1, 'дед — над единственным сыном, а не в углу');

  // С 10.10 просвет один на всех соседей ряда — 40, как у MyHeritage
  // (решение владельца «40 px как у MyHeritage»; прежнее правило 19.09
  // «между семьями шире» заменено).
  const siblingGap = x('a2') - x('a1');
  const familyGap = x('b1') - x('a2');
  assert.equal(familyGap, siblingGap, `просвет между семьями (${familyGap}) и братьями (${siblingGap}) — один`);
});

// Владелец 19.09: «жена должна быть всегда справа», а пара, у которой мужа
// тянет к его родителям, а жену — к своим, разъезжалась на полэкрана с
// кольцом посередине. Пара — жёсткий блок: муж слева, жена справа, между
// ними ровно просвет пары, что бы ни тянуло каждого в отдельности.
test('пара стоит вплотную, муж слева, жена справа — при любом порядке ввода', () => {
  const people = [
    { ...person('wife'), sex: 'female' },
    { ...person('husband'), sex: 'male' },
    // Отец жены идёт первым по идентификатору: обход в глубину поставил бы
    // жену слева, если бы порядок в паре не приводился к «муж — жена».
    person('zz-hf'),
    person('aa-wf'),
    person('kid')
  ];
  const links = [
    link('m', 'wife', 'husband', 'spouse'),
    link('hf-h', 'zz-hf', 'husband', 'parent'),
    link('wf-w', 'aa-wf', 'wife', 'parent'),
    link('h-k', 'husband', 'kid', 'parent'),
    link('w-k', 'wife', 'kid', 'parent')
  ];
  const { byId } = layoutOf(people, links);
  const husband = byId.get('husband');
  const wife = byId.get('wife');
  assert.ok(husband.position.x < wife.position.x, 'муж должен стоять слева от жены');
  assert.equal(husband.layer, wife.layer);
  assert.ok(
    wife.position.x - husband.position.x <= NODE_WIDTH + 24 + 0.5,
    `супруги должны стоять вплотную (${wife.position.x - husband.position.x})`
  );
});

// Владелец 10.10, снимок: Peter Martens 1961 и Надежда Варфоломеева — у неё
// пол не записан (импорт 17.09), и она стояла слева. «Жена в любом варианте
// должна быть справа»: если пол известен хотя бы у одного, мужчина слева,
// женщина справа.
test('пол жены не записан — муж всё равно слева, она справа', () => {
  const people = [person('aa-nadezhda'), { ...person('zz-peter'), sex: 'male' }, person('kid1'), person('kid2')];
  const links = [
    link('m', 'aa-nadezhda', 'zz-peter', 'spouse'),
    ...['kid1', 'kid2'].flatMap((k) => [link(`p-${k}`, 'zz-peter', k, 'parent'), link(`n-${k}`, 'aa-nadezhda', k, 'parent')])
  ];
  const { byId } = layoutOf(people, links);
  assert.ok(byId.get('zz-peter').position.x < byId.get('aa-nadezhda').position.x, 'Peter слева, Надежда справа');
});

test('пол мужа не записан, жена — женщина: она справа', () => {
  const people = [{ ...person('aa-wife'), sex: 'female' }, person('zz-husband'), person('kid')];
  const links = [link('m', 'aa-wife', 'zz-husband', 'spouse'), link('h-k', 'zz-husband', 'kid', 'parent'), link('w-k', 'aa-wife', 'kid', 'parent')];
  const { byId } = layoutOf(people, links);
  assert.ok(byId.get('zz-husband').position.x < byId.get('aa-wife').position.x, 'жена справа');
});

test('дети двух братьев не перемешиваются, когда супруга без родителей идёт в корнях раньше прадеда', () => {
  // Семья Martens, снимок владельца 20.09.2026: Heinrich без даты, его сын
  // Peter (1911) женат на Helena (1909), у которой родителей в дереве нет.
  // Сыновья Peter — Johann (1939) и Jacob (1955), у каждого свои дети,
  // супруги сыновей скрыты. Раньше дети Jacob уходили под Johann и наоборот.
  const people = [
    person('Heinrich'), person('Peter', '1911-06-14'), person('Helena', '1909-01-01'),
    person('Johann', '1939-05-12'), person('Jacob', '1955-01-01'),
    person('Peter61', '1961-12-10'), person('Johann64', '1964-02-11'), person('Gennadi', '1966-08-27'),
    person('HelenaM'), person('Irene'), person('JacobM'), person('JohannM')
  ];
  const relationships = [
    link('r1', 'Heinrich', 'Peter', 'parent'),
    link('r2', 'Peter', 'Helena', 'spouse'),
    link('r3', 'Peter', 'Johann', 'parent'), link('r4', 'Peter', 'Jacob', 'parent'),
    link('r6', 'Johann', 'Peter61', 'parent'), link('r8', 'Johann', 'Johann64', 'parent'), link('r10', 'Johann', 'Gennadi', 'parent'),
    link('r12', 'Jacob', 'HelenaM', 'parent'), link('r13', 'Jacob', 'Irene', 'parent'),
    link('r14', 'Jacob', 'JacobM', 'parent'), link('r15', 'Jacob', 'JohannM', 'parent')
  ];
  const { byId } = layoutOf(people, relationships);
  const xOf = (id) => byId.get(id).position.x;
  const johannKids = ['Peter61', 'Johann64', 'Gennadi'].map(xOf);
  const jacobKids = ['HelenaM', 'Irene', 'JacobM', 'JohannM'].map(xOf);
  // Johann стоит левее Jacob — и все его дети левее всех детей Jacob.
  assert.ok(xOf('Johann') < xOf('Jacob'), 'Johann левее Jacob');
  assert.ok(Math.max(...johannKids) < Math.min(...jacobKids), 'дети Johann все левее детей Jacob');
  // Каждый родитель стоит над серединой своих детей, а не над чужими.
  const middle = (xs) => (Math.min(...xs) + Math.max(...xs)) / 2;
  assert.ok(Math.abs(xOf('Johann') - middle(johannKids)) < 1, 'Johann над своими детьми');
  assert.ok(Math.abs(xOf('Jacob') - middle(jacobKids)) < 1, 'Jacob над своими детьми');
});

test('муж и жена над детьми: кольцо пары по центру, один ребёнок — прямо под кольцом', () => {
  // С 03.10 (№12) жена — мать детей мужа на схеме, даже если матерью не
  // записана: «муж и жена — естественно родители». Поэтому над сыновьями
  // Peter по центру стоит кольцо пары Peter + Helena, а Peter у Heinrich и
  // Susanna — единственный ребёнок, и линия из их кольца идёт прямо вниз.
  // Замечание владельца 03.10 (№10), образец — MyHeritage: один ребёнок —
  // прямая линия вниз, двое — родитель посередине над обоими. У Peter жена
  // Helena записана только супругой, дети — за ним одним. Бездетное кольцо
  // пары держало Peter в левом краю, и линия к детям уходила вбок.
  const people = ['heinrich', 'susanna', 'peter', 'helena', 'johann', 'alexandra', 'jacob',
    'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].map((id) => person(id, '1900-01-01'));
  const relationships = [
    link('s1', 'heinrich', 'susanna', 'spouse'),
    link('s2', 'peter', 'helena', 'spouse'),
    link('s3', 'johann', 'alexandra', 'spouse'),
    link('p1', 'heinrich', 'peter', 'parent'),
    link('p2', 'peter', 'johann', 'parent'),
    link('p3', 'peter', 'jacob', 'parent'),
    ...['k1', 'k2', 'k3'].flatMap((k, i) => [link(`a${i}`, 'johann', k, 'parent'), link(`b${i}`, 'alexandra', k, 'parent')]),
    ...['k4', 'k5', 'k6', 'k7'].map((k, i) => link(`c${i}`, 'jacob', k, 'parent'))
  ];
  // С 10.10 (решение «2б», образец MyHeritage) пара стоит над серединой
  // всего блока потомков с супругами; Heinrich + Susanna — предки выбранного
  // Johann и стоят прямо над своим единственным сыном (снимок 15).
  const { byId, graph } = layoutOf(people, relationships, undefined, 'johann');
  const ring = (a, b) => byId.get([...graph.unions.values()].find((u) => [...u.partners].sort().join() === [a, b].sort().join()).id).position.x;
  const x = (id) => byId.get(id).position.x;

  const block = ['johann', 'alexandra', 'jacob', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].map(x);
  const middle = (Math.min(...block) + Math.max(...block)) / 2;
  assert.ok(Math.abs(ring('peter', 'helena') - middle) < 1, `кольцо Peter + Helena над серединой блока потомков: ${ring('peter', 'helena')} против ${middle}`);
  assert.ok(Math.abs(ring('heinrich', 'susanna') - x('peter')) < 1, 'один сын-предок — кольцо Heinrich + Susanna прямо над Peter');
  assert.ok(Math.abs(x('helena') - x('peter')) <= CARD_METRICS.standard.width + 60, 'Helena рядом с мужем');
  assert.ok(Math.abs(x('susanna') - x('heinrich')) <= CARD_METRICS.standard.width + 60, 'Susanna рядом с мужем');
});

test('D91: выбранный ребёнок со своей семьёй не стоит под стволом — пара над серединой блока, дуга у ребёнка', () => {
  // Образец MyHeritage 31.10.2026: у Johann Peter и Alexandra три сына, младший
  // Gennadi выбран, у него жена Elena и четверо детей. Ствол родителей стоит в
  // середине блока потомков (от Peter до детей Gennadi), поэтому Gennadi
  // оказывается под матерью, перекладина идёт вбок и у него появляется дуга.
  // Прежнее исключение «пара прямо над предком выбранного» ставило кольцо
  // ровно над Gennadi: линия шла прямой вертикалью, дуги не было.
  const ids = ['jp', 'am', 'peter61', 'johann64', 'gennadi', 'elena', 'ilja', 'dennis', 'victoria', 'evelyn'];
  const born = { jp: '1939', am: '1939', peter61: '1961', johann64: '1964', gennadi: '1966', elena: '1971', ilja: '1992', dennis: '1996', victoria: '1998', evelyn: '2000' };
  const people = ids.map((id) => person(id, born[id]));
  const relationships = [
    link('s1', 'jp', 'am', 'spouse'),
    link('s2', 'gennadi', 'elena', 'spouse'),
    ...['peter61', 'johann64', 'gennadi'].flatMap((k, i) => [link(`jp-${i}`, 'jp', k, 'parent'), link(`am-${i}`, 'am', k, 'parent')]),
    ...['ilja', 'dennis', 'victoria', 'evelyn'].flatMap((k, i) => [link(`g-${i}`, 'gennadi', k, 'parent'), link(`e-${i}`, 'elena', k, 'parent')])
  ];
  const { byId, graph } = layoutOf(people, relationships, undefined, 'gennadi');
  const ring = (a, b) => byId.get([...graph.unions.values()].find((u) => [...u.partners].sort().join() === [a, b].sort().join()).id).position.x;
  const x = (id) => byId.get(id).position.x;

  const block = ['peter61', 'johann64', 'gennadi', 'elena', 'ilja', 'dennis', 'victoria', 'evelyn'].map(x);
  const middle = (Math.min(...block) + Math.max(...block)) / 2;
  assert.ok(Math.abs(ring('jp', 'am') - middle) < 1, `ствол родителей в середине блока потомков: ${ring('jp', 'am')} против ${middle}`);
  // Допуск прямой вертикали у линий — 21 px (ALIGN_TOLERANCE): смещение больше
  // него — перекладина идёт вбок с дугой.
  const offset = Math.abs(ring('jp', 'am') - x('gennadi'));
  assert.ok(offset > 21, `Gennadi стоит не под стволом: смещение ${offset} px`);
  // Образец: ствол правее центра матери не уходит дальше её карточки.
  assert.ok(x('gennadi') > ring('jp', 'am'), 'Gennadi правее ствола');
  // Блоки братьев в своих полосах: дети Gennadi не заходят под Johann, левый
  // край их блока — не ближе ширины карточки и просвета 40 к Johann.
  const step = CARD_METRICS.standard.width + 40;
  const kidsLeft = Math.min(...['ilja', 'dennis', 'victoria', 'evelyn'].map(x));
  assert.ok(kidsLeft - x('johann64') >= step - 1, `дети Gennadi не под братом: ${kidsLeft - x('johann64')} против ${step}`);
  assert.ok(x('johann64') - x('peter61') >= step - 1, 'Johann не ближе шага к Peter');
});

test('D91: брак двоюродных — один человек в ветвях двух братьев, упаковка не зацикливается и карточки не наезжают', () => {
  // У братьев a и b общие потомки: дети a и b (двоюродные) поженились. Сдвиг
  // ветви одного брата уводит общего человека от другого, поэтому для такого
  // союза упаковка отключена; раскладка обязана закончиться, а карточки в ряду —
  // не наезжать друг на друга.
  const ids = ['f', 'm', 'a', 'aw', 'b', 'bw', 'ac', 'bc', 'g'];
  const people = ids.map((id, i) => person(id, `19${10 + i}`));
  const relationships = [
    link('s1', 'f', 'm', 'spouse'),
    link('s2', 'a', 'aw', 'spouse'),
    link('s3', 'b', 'bw', 'spouse'),
    link('s4', 'ac', 'bc', 'spouse'),
    ...['a', 'b'].flatMap((k) => [link(`f-${k}`, 'f', k, 'parent'), link(`m-${k}`, 'm', k, 'parent')]),
    link('a-ac', 'a', 'ac', 'parent'), link('aw-ac', 'aw', 'ac', 'parent'),
    link('b-bc', 'b', 'bc', 'parent'), link('bw-bc', 'bw', 'bc', 'parent'),
    link('ac-g', 'ac', 'g', 'parent'), link('bc-g', 'bc', 'g', 'parent')
  ];
  const { result } = layoutOf(people, relationships);
  const persons = result.nodes.filter((entry) => ids.includes(entry.id));
  assert.equal(persons.length, ids.length, 'все люди разложены');
  persons.forEach((entry) => assert.ok(Number.isFinite(entry.position.x), `x конечен: ${entry.id}`));
  const rows = new Map();
  persons.forEach((entry) => rows.set(entry.position.y, [...(rows.get(entry.position.y) ?? []), entry.position.x]));
  const width = CARD_METRICS.standard.width;
  rows.forEach((xs, y) => {
    const sorted = [...xs].sort((p, q) => p - q);
    for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i] - sorted[i - 1] >= width - 1, `карточки в ряду y=${y} наезжают`);
  });
  const span = Math.max(...persons.map((entry) => entry.position.x)) - Math.min(...persons.map((entry) => entry.position.x));
  assert.ok(span < 20 * (width + 40), `ряд не раздулся: ширина ${span}`);
});

test('D91: у брата без семьи рядом с братом с семьёй полосы не пересекаются, ряды не перекрываются', () => {
  // Без своих семей братья стоят вплотную; у среднего из трёх семья — его блок
  // занимает свою полосу, соседние стоят по краям от неё.
  const ids = ['f', 'm', 'a', 'b', 'c', 'bw', 'b1', 'b2', 'b3'];
  const people = ids.map((id, i) => person(id, `19${10 + i}`));
  const relationships = [
    link('s1', 'f', 'm', 'spouse'),
    link('s2', 'b', 'bw', 'spouse'),
    ...['a', 'b', 'c'].flatMap((k) => [link(`f-${k}`, 'f', k, 'parent'), link(`m-${k}`, 'm', k, 'parent')]),
    ...['b1', 'b2', 'b3'].flatMap((k, i) => [link(`b-${i}`, 'b', k, 'parent'), link(`w-${i}`, 'bw', k, 'parent')])
  ];
  const { byId } = layoutOf(people, relationships);
  const x = (id) => byId.get(id).position.x;
  const step = CARD_METRICS.standard.width + 40;
  const kids = ['b1', 'b2', 'b3'].map(x);
  assert.ok(x('b') - x('a') >= step - 1, 'a левее b не ближе шага');
  assert.ok(Math.min(...kids) - x('a') >= step - 1, 'дети b не под a');
  assert.ok(x('c') - Math.max(x('bw'), ...kids) >= step - 1, 'c правее блока b не ближе шага');
});

test('кольцо пары ровно над серединой блока потомков, даже когда семьи детей разной ширины', () => {
  // Замечание владельца 04.10: после разведения наложений пара стояла в
  // стороне на 16–30 px. С 10.10 (решение «2б», образец MyHeritage) цель —
  // середина всего блока потомков с супругами, а не средний ребёнок.
  const people = ['f', 'm', 'a', 'b', 'c', 'aw', 'cw', 'a1', 'a2', 'a3', 'a4', 'c1', 'g', 'gm', 'x', 'y']
    .map((id) => person(id, '1900-01-01'));
  const relationships = [
    link('s1', 'f', 'm', 'spouse'),
    link('s2', 'a', 'aw', 'spouse'),
    link('s3', 'c', 'cw', 'spouse'),
    link('s4', 'g', 'gm', 'spouse'),
    ...['a', 'b', 'c'].flatMap((k) => [link(`f-${k}`, 'f', k, 'parent'), link(`m-${k}`, 'm', k, 'parent')]),
    ...['a1', 'a2', 'a3', 'a4'].flatMap((k) => [link(`a-${k}`, 'a', k, 'parent'), link(`aw-${k}`, 'aw', k, 'parent')]),
    link('c-c1', 'c', 'c1', 'parent'),
    link('cw-c1', 'cw', 'c1', 'parent'),
    ...['x', 'y'].flatMap((k) => [link(`g-${k}`, 'g', k, 'parent'), link(`gm-${k}`, 'gm', k, 'parent')])
  ];
  const { byId, graph } = layoutOf(people, relationships);
  const x = (id) => byId.get(id).position.x;
  const ring = (a, b) => x(unionIdOf(graph, [a, b]));

  const block = ['a', 'aw', 'b', 'c', 'cw', 'a1', 'a2', 'a3', 'a4', 'c1'].map(x);
  const blockMiddle = (Math.min(...block) + Math.max(...block)) / 2;
  assert.ok(Math.abs(ring('f', 'm') - blockMiddle) < 1, `кольцо f + m над серединой блока: ${ring('f', 'm')} против ${blockMiddle}`);
  const fourMiddle = (x('a1') + x('a4')) / 2;
  assert.ok(Math.abs(ring('a', 'aw') - fourMiddle) < 1, `кольцо a + aw над серединой четверых: ${ring('a', 'aw')} против ${fourMiddle}`);
  assert.ok(Math.abs(ring('c', 'cw') - x('c1')) < 1, 'один ребёнок — прямо под кольцом');
  assert.ok(Math.abs(ring('g', 'gm') - (x('x') + x('y')) / 2) < 1, 'соседняя семья тоже ровно над детьми');

  const layers = new Map();
  for (const entry of byId.values()) {
    if (!graph.persons.has(entry.id)) continue;
    const row = layers.get(entry.position.y) ?? [];
    row.push(entry.position.x);
    layers.set(entry.position.y, row);
  }
  for (const row of layers.values()) {
    row.sort((p, q) => p - q);
    for (let i = 1; i < row.length; i += 1) {
      assert.ok(row[i] - row[i - 1] >= NODE_WIDTH, `карточки одного ряда не накладываются: ${row[i - 1]} и ${row[i]}`);
    }
  }
});

test('просвет между поколениями задаётся: в «Древе» шире, чем в «Альбоме»', () => {
  // Решение владельца 04.10, вариант «а»: над карточкой «Древа» ряд значков,
  // просвет 80; в «Альбоме» значков нет — прежние 56.
  const graph = buildTreeGraph([person('p'), person('c')], [link('p-c', 'p', 'c', 'parent')]);
  const nodes = [...graph.persons.values(), ...graph.unions.values()];
  const yOf = (result, id) => result.nodes.find((entry) => entry.id === id).position.y;
  const tree = calculateLayout(nodes, graph.edges, CARD_METRICS.standard, 80);
  const album = calculateLayout(nodes, graph.edges, CARD_METRICS.standard);
  assert.equal(yOf(tree, 'c') - yOf(tree, 'p'), CARD_METRICS.standard.height + 80);
  assert.equal(yOf(album, 'c') - yOf(album, 'p'), CARD_METRICS.standard.height + LAYER_SPACING);
});
