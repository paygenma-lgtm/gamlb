// Совместимость видимости со старым виджетом.
//
// Проверки и данные взяты один в один из `apps/web/tests/tree-logic.test.mjs`
// (блок «линия»), но обращены к новому ядру. Тот файл вырезает функции из
// `apps/web/index.html` и исполняет их — проверить им TypeScript нельзя,
// поэтому здесь те же сценарии прогоняются через `visibility.ts`.
//
// Пока оба экрана живут одновременно, работают оба набора: старый сторожит
// виджет на главной, этот — новый экран.
//
// Запуск: node --test apps/web-tree/tests/visibility.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-visibility-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/visibility.ts', import.meta.url), 'utf8');
writeFileSync(
  join(outDir, 'visibility.js'),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);

const { visiblePersonIds, keepVisible, nextLineState } = await import(
  `file://${join(outDir, 'visibility.js')}`
);

/**
 * Те же данные, что в тестах старого виджета: дед, отец с матерью, трое
 * сыновей, у среднего жена, её отец и сестра, и двое внуков.
 */
const PEOPLE = ['ded', 'otec', 'mat', 'ya', 'brat', 'zhena', 'test', 'svoyachenica', 'syn', 'vnuk'].map(
  (id) => ({ id })
);

const REL = [
  ['r1', 'parent', 'ded', 'otec'],
  ['r2', 'parent', 'otec', 'ya'],
  ['r3', 'parent', 'otec', 'brat'],
  ['r4', 'parent', 'mat', 'ya'],
  ['r5', 'parent', 'mat', 'brat'],
  ['r6', 'parent', 'ya', 'syn'],
  ['r7', 'parent', 'zhena', 'syn'],
  ['r8', 'parent', 'syn', 'vnuk'],
  ['r9', 'parent', 'test', 'zhena'],
  ['r10', 'parent', 'test', 'svoyachenica'],
  ['r11', 'spouse', 'ya', 'zhena'],
  ['r12', 'spouse', 'otec', 'mat']
].map(([id, type, from, to]) => ({ id, fromPersonId: from, toPersonId: to, type }));

function visible(lineFor, lineMode, genLimit, anchorId = 'ya') {
  return visiblePersonIds(PEOPLE, REL, { lineFor, lineMode, genLimit, anchorId });
}

test('положение 1 показывает родителей, себя и детей', () => {
  const shown = visible('ya', 'line', 1);

  assert.ok(shown.has('otec'), 'отец виден');
  assert.ok(shown.has('mat'), 'мать видна');
  assert.ok(shown.has('ya'));
  assert.ok(shown.has('zhena'), 'супруга видна');
  assert.ok(shown.has('syn'), 'сын виден');
  assert.ok(shown.has('brat'), 'родной брат входит в линию');

  assert.ok(!shown.has('ded'), 'дед — второе колено, при положении 1 скрыт');
  assert.ok(!shown.has('vnuk'), 'внук — второе колено вниз, скрыт');
  assert.ok(!shown.has('test'), 'родня жены не входит в линию мужа');
});

test('каждое деление ползунка добавляет по уровню в обе стороны', () => {
  const shown = visible('ya', 'line', 2);
  assert.ok(shown.has('ded'), 'дед появился на втором делении');
  assert.ok(shown.has('vnuk'), 'внук появился на втором делении');
});

test('положение 5+ снимает ограничение', () => {
  const shown = visible('ya', 'line', 5);
  assert.ok(shown.has('ded'));
  assert.ok(shown.has('vnuk'));
});

test('раскрытие линии отца убирает внуков', () => {
  const shown = visible('otec', 'line', 1);

  assert.ok(shown.has('ded'), 'дед — родитель отца');
  assert.ok(shown.has('otec'));
  assert.ok(shown.has('mat'), 'жена отца');
  assert.ok(shown.has('ya'), 'сын отца');
  assert.ok(shown.has('brat'), 'второй сын отца');

  assert.ok(!shown.has('syn'), 'внук отца уходит: это следующее колено');
  assert.ok(!shown.has('vnuk'));
});

test('раскрытие линии жены показывает её родню и убирает родню мужа', () => {
  const shown = visible('zhena', 'line', 1);

  assert.ok(shown.has('test'), 'отец жены появился');
  assert.ok(shown.has('svoyachenica'), 'сестра жены появилась');
  assert.ok(shown.has('zhena'));
  assert.ok(shown.has('ya'), 'муж остаётся как супруг');
  assert.ok(shown.has('syn'), 'общий сын остаётся');

  assert.ok(!shown.has('otec'), 'родители мужа скрыты');
  assert.ok(!shown.has('brat'), 'брат мужа скрыт: он не входит в линию жены');
});

test('повторное нажатие оставляет только семью', () => {
  const shown = visible('ya', 'family', 3);

  assert.ok(shown.has('ya'));
  assert.ok(shown.has('zhena'), 'супруга остаётся');
  assert.ok(shown.has('syn'), 'дети остаются');

  assert.ok(!shown.has('otec'), 'родители уходят в режиме одной семьи');
  assert.ok(!shown.has('brat'), 'братья тоже уходят: остаётся только своя семья');
  assert.ok(!shown.has('vnuk'), 'внуки тоже не показываются');
});

test('без выбранной линии и без главного лица видно всех', () => {
  const shown = visiblePersonIds(PEOPLE, REL, {
    lineFor: null,
    lineMode: 'line',
    genLimit: 1,
    anchorId: null
  });
  assert.equal(shown.size, PEOPLE.length);
});

test('несуществующая линия откатывается к главному лицу дерева', () => {
  const shown = visible('нет-такого', 'line', 1, 'ya');
  assert.ok(shown.has('ya'), 'корнем становится главное лицо');
  assert.ok(shown.has('otec'));
});

test('связи фильтруются вместе с людьми', () => {
  const shown = visible('ya', 'family', 1);
  const kept = keepVisible(PEOPLE, REL, shown);

  assert.deepEqual(
    kept.people.map((person) => person.id).sort(),
    [...shown].sort()
  );
  assert.ok(
    kept.relationships.every((link) => shown.has(link.fromPersonId) && shown.has(link.toPersonId)),
    'не должно остаться связей на скрытых людей'
  );
});

test('нажатие по кругу: другой человек — линия, тот же — семья, снова — линия', () => {
  const first = nextLineState({ lineFor: null, lineMode: 'line' }, 'ya');
  assert.deepEqual(first, { lineFor: 'ya', lineMode: 'line' });

  const second = nextLineState(first, 'ya');
  assert.deepEqual(second, { lineFor: 'ya', lineMode: 'family' });

  const third = nextLineState(second, 'ya');
  assert.deepEqual(third, { lineFor: 'ya', lineMode: 'line' });

  const other = nextLineState(third, 'zhena');
  assert.deepEqual(other, { lineFor: 'zhena', lineMode: 'line' }, 'чужая линия открывается целиком');
});

test('главное лицо — первый внесённый человек, пока корень не назначен', async () => {
  const { anchorPersonId } = await import(`file://${join(outDir, 'visibility.js')}`);
  const people = [
    { id: 'later', createdAt: '2026-02-01T00:00:00Z' },
    { id: 'first', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'middle', createdAt: '2026-01-15T00:00:00Z' }
  ];
  assert.equal(anchorPersonId(people, null), 'first');
  assert.equal(anchorPersonId(people, 'middle'), 'middle', 'назначенный корень важнее даты');
  assert.equal(anchorPersonId(people, 'нет-такого'), 'first', 'несуществующий корень игнорируется');
  assert.equal(anchorPersonId([], null), null);
});

// ── Сворачивание ветвей и защита от циклов ─────────────────────────────────

const { withoutCollapsedBranches, wouldCreateCycle } = await import(`file://${join(outDir, 'visibility.js')}`);
const ALL = new Set(PEOPLE.map((person) => person.id));

test('сворачивание прячет потомков, но не самого человека', () => {
  // Дед — единственный родитель отца: сворачиваем деда, отец уходит.
  const shown = withoutCollapsedBranches(REL, ALL, new Set(['ded']));
  assert.ok(shown.has('ded'), 'свёрнутый остаётся на экране');
  assert.ok(!shown.has('otec'), 'отец скрыт: других видимых родителей у него нет');
  assert.ok(shown.has('ya'), 'сын остаётся: мать видна и не свёрнута');
});

test('потомок остаётся, пока хоть один его видимый родитель не свёрнут', () => {
  const fatherOnly = withoutCollapsedBranches(REL, ALL, new Set(['otec']));
  assert.ok(fatherOnly.has('ya'), 'свёрнут только отец — сын виден через мать');

  const both = withoutCollapsedBranches(REL, ALL, new Set(['otec', 'mat']));
  assert.ok(!both.has('ya'), 'свёрнуты оба родителя — сын скрыт');
  assert.ok(!both.has('brat'), 'и его брат тоже');
  assert.ok(both.has('syn'), 'внук остаётся: его мать (zhena) видна и не свёрнута');

  const whole = withoutCollapsedBranches(REL, ALL, new Set(['otec', 'mat', 'zhena']));
  assert.ok(!whole.has('syn'), 'свёрнуты все пути сверху — внук скрыт');
  assert.ok(!whole.has('vnuk'), 'и правнук вслед за ним');
});

test('пустой список свёрнутых ничего не меняет', () => {
  const shown = withoutCollapsedBranches(REL, ALL, new Set());
  assert.equal(shown.size, ALL.size);
});

test('свёрнутый, которого нет на экране, ничего не прячет', () => {
  const visible = new Set(['ya', 'zhena', 'syn']);
  const shown = withoutCollapsedBranches(REL, visible, new Set(['otec']));
  assert.deepEqual([...shown].sort(), ['syn', 'ya', 'zhena']);
});

test('цикл: ребёнок не может стать родителем своего предка', () => {
  assert.ok(wouldCreateCycle(REL, 'syn', 'ded'), 'внук → дед замкнул бы круг');
  assert.ok(wouldCreateCycle(REL, 'vnuk', 'ya'), 'правнук → сын замкнул бы круг');
  assert.ok(wouldCreateCycle(REL, 'ya', 'ya'), 'связь на самого себя — цикл');
  assert.ok(!wouldCreateCycle(REL, 'ded', 'svoyachenica'), 'посторонняя связь — не цикл');
  assert.ok(!wouldCreateCycle(REL, 'brat', 'syn'), 'дядя → племянник — не цикл');
});

// ── Двоюродная родня (2Б) ─────────────────────────────────────────────────
// Боковые ветви по умолчанию скрыты: раскрытие линии не должно тянуть за
// собой семьи всех дядей. Галочка в панели их добавляет — братьев и сестёр
// предков вместе с потомками, вниз ровно настолько, насколько предок отстоит
// вверх: от дяди показываются его дети, но не внуки.

test('по умолчанию дядя и двоюродный брат не показываются', () => {
  const people = ['ded', 'otec', 'dyadya', 'ya', 'kuzen'].map((id) => ({ id }));
  const relationships = [
    ['r1', 'ded', 'otec'],
    ['r2', 'ded', 'dyadya'],
    ['r3', 'otec', 'ya'],
    ['r4', 'dyadya', 'kuzen']
  ].map(([id, from, to]) => ({ id, fromPersonId: from, toPersonId: to, type: 'parent' }));

  const visible = visiblePersonIds(people, relationships, {
    lineFor: 'ya',
    lineMode: 'line',
    genLimit: 2,
    anchorId: 'ya'
  });

  assert.ok(visible.has('otec'), 'отец входит в линию');
  assert.ok(visible.has('ded'), 'дед входит в линию');
  assert.ok(!visible.has('dyadya'), 'дядя — боковая ветвь');
  assert.ok(!visible.has('kuzen'), 'двоюродный брат — боковая ветвь');
});

test('галочка добавляет дядю и его детей', () => {
  const people = ['ded', 'otec', 'dyadya', 'ya', 'kuzen', 'kuzenSyn'].map((id) => ({ id }));
  const relationships = [
    ['r1', 'ded', 'otec'],
    ['r2', 'ded', 'dyadya'],
    ['r3', 'otec', 'ya'],
    ['r4', 'dyadya', 'kuzen'],
    ['r5', 'kuzen', 'kuzenSyn']
  ].map(([id, from, to]) => ({ id, fromPersonId: from, toPersonId: to, type: 'parent' }));

  const visible = visiblePersonIds(people, relationships, {
    lineFor: 'ya',
    lineMode: 'line',
    genLimit: 2,
    anchorId: 'ya',
    showCousins: true
  });

  assert.ok(visible.has('dyadya'), 'дядя — брат отца');
  assert.ok(visible.has('kuzen'), 'двоюродный брат — сын дяди');
  // Дядя отстоит на один уровень вверх, значит вниз от него делается один
  // шаг: его сын виден, внук уже нет.
  assert.ok(!visible.has('kuzenSyn'), 'сын двоюродного брата дальше боковой ветви');
});

test('галочка не трогает режим «только семья»', () => {
  const people = ['ded', 'otec', 'dyadya', 'ya'].map((id) => ({ id }));
  const relationships = [
    ['r1', 'ded', 'otec'],
    ['r2', 'ded', 'dyadya'],
    ['r3', 'otec', 'ya']
  ].map(([id, from, to]) => ({ id, fromPersonId: from, toPersonId: to, type: 'parent' }));

  const visible = visiblePersonIds(people, relationships, {
    lineFor: 'ya',
    lineMode: 'family',
    genLimit: 5,
    anchorId: 'ya',
    showCousins: true
  });

  assert.ok(!visible.has('dyadya'), 'в режиме семьи боковых ветвей нет');
  assert.ok(!visible.has('otec'), 'в режиме семьи родителей тоже нет');
});

// ── Раздельная глубина и пилюли (очередь 4.8, 20.09.2026) ─────────────────

test('раздельная глубина: три вверх и одно вниз от корня', () => {
  const ids = visiblePersonIds(PEOPLE, REL, { lineFor: null, lineMode: 'line', genLimit: 1, genUp: 3, genDown: 1, anchorId: 'ya' });
  assert.ok(ids.has('ded'), 'дед на втором уровне вверх виден');
  assert.ok(ids.has('syn'), 'сын на первом уровне вниз виден');
  assert.ok(!ids.has('vnuk'), 'внук на втором уровне вниз скрыт');
});

test('ноль в одну сторону: только вверх от предка', () => {
  const ids = visiblePersonIds(PEOPLE, REL, { lineFor: 'otec', lineMode: 'line', genLimit: 1, genUp: 3, genDown: 0, anchorId: 'ya' });
  assert.ok(ids.has('ded'));
  assert.ok(!ids.has('ya') && !ids.has('brat'), 'детей отца нет');
  assert.ok(ids.has('mat'), 'супруг корня остаётся');
});

// Пилюли с 09.10 — по правилу владельца «человек в центр, ползунок не
// двигается»; правила 20.09 (3 вверх / 3 вниз, круг у корня) сняты.
// Проверки — в pill-family.test.mjs.

test('ползунок по образцу MyHeritage: 1 — семья отца, 2 — линия деда, 3 — прадеда, 4 — прапрадеда, 5 — вся мужская линия', () => {
  // Решение владельца 03.10 (снимок MyHeritage, «и так наверх и вниз»):
  // положение N — N поколений вверх по мужской линии и N вниз от выбранного.
  // 1 — выбранный с женой, родители, братья, дети; дети братьев скрыты.
  // 5 — все потомки самого дальнего предка по отцу. Линий матери и жены нет.
  const sexes = {
    praprad: 'male', praded: 'male', ded: 'male', babka: 'female', otec: 'male', mat: 'female',
    ya: 'male', zhena: 'female', brat: 'male', plemyannik: 'male', dyadya: 'male', kuzen: 'male',
    kuzenSyn: 'male', syn: 'male', vnuk: 'male', pravnuk: 'male', matOtec: 'male', test: 'male'
  };
  const people = Object.entries(sexes).map(([id, sex]) => ({ id, sex }));
  const rel = [
    ['parent', 'praprad', 'praded'], ['parent', 'praded', 'ded'], ['parent', 'ded', 'otec'], ['parent', 'babka', 'otec'],
    ['parent', 'ded', 'dyadya'], ['parent', 'dyadya', 'kuzen'], ['parent', 'kuzen', 'kuzenSyn'],
    ['parent', 'otec', 'ya'], ['parent', 'mat', 'ya'], ['parent', 'otec', 'brat'], ['parent', 'brat', 'plemyannik'],
    ['parent', 'ya', 'syn'], ['parent', 'syn', 'vnuk'], ['parent', 'vnuk', 'pravnuk'],
    ['parent', 'matOtec', 'mat'], ['parent', 'test', 'zhena'],
    ['spouse', 'ded', 'babka'], ['spouse', 'otec', 'mat'], ['spouse', 'ya', 'zhena']
  ].map(([type, from, to], index) => ({ id: `m${index}`, fromPersonId: from, toPersonId: to, type }));
  const at = (position) =>
    [...visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'clan', genLimit: position, genUp: position, genDown: position, anchorId: 'ya' })].sort();

  assert.deepEqual(at(1), ['brat', 'mat', 'otec', 'syn', 'ya', 'zhena'].sort(), '1 — семья отца: родители, братья, дети');
  assert.deepEqual(at(2), [...at(1), 'babka', 'ded', 'dyadya', 'kuzen', 'vnuk'].sort(), '2 — линия деда и внуки');
  assert.deepEqual(at(3), [...at(2), 'praded', 'pravnuk'].sort(), '3 — линия прадеда и правнуки');
  assert.deepEqual(at(4), [...at(3), 'praprad'].sort(), '4 — линия прапрадеда');
  assert.deepEqual(at(5), [...at(4), 'kuzenSyn', 'plemyannik'].sort(), '5 — вся мужская линия без ограничения вниз');
  for (const position of [1, 2, 3, 4, 5]) {
    assert.ok(!at(position).includes('matOtec') && !at(position).includes('test'), `чужие линии не на дереве (${position})`);
  }
});

test('при открытии — род от прадеда: ползунок на положении 1', async () => {
  // Решение владельца 03.10 (отменяет «3 вверх и 1 вниз» от 20.09): дерево
  // открывается в положении 1 — прадед главного лица и все его потомки.
  const { OPEN_STATE } = await import(`file://${join(outDir, 'visibility.js')}`);
  assert.deepEqual(OPEN_STATE, { lineMode: 'clan', genUp: 1, genDown: 1 });
  const store = readFileSync(new URL('../src/shared/model/treeStore.ts', import.meta.url), 'utf8');
  const uses = store.match(/\.\.\.OPEN_STATE/g) ?? [];
  assert.equal(uses.length, 2, 'хранилище берёт OPEN_STATE и при старте, и при смене дерева');
});

test('супруг прямого предка виден, даже если не записан родителем; у брата — нет', () => {
  // Замечание владельца 03.10 (№6): жёны Peter и Heinrich Martens записаны
  // супругами, но не матерями детей — и пропадали с экрана: супруг
  // показывался только у корня линии. Теперь супруг виден у каждого прямого
  // предка; у боковых (брат, дядя) — по-прежнему нет (решение 20.09).
  const people = [...PEOPLE, { id: 'babka' }, { id: 'nevestka' }];
  const rel = [
    ...REL,
    { id: 's1', fromPersonId: 'ded', toPersonId: 'babka', type: 'spouse' },
    { id: 's2', fromPersonId: 'brat', toPersonId: 'nevestka', type: 'spouse' }
  ];
  const shown = visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'line', genLimit: 2, anchorId: 'ya' });
  assert.ok(shown.has('ded'));
  assert.ok(shown.has('babka'), 'жена деда видна рядом с ним');
  assert.ok(shown.has('brat'));
  assert.ok(!shown.has('nevestka'), 'жена брата не всплывает');
  // Деда на экране нет — нет и его жены.
  const near = visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'line', genLimit: 1, anchorId: 'ya' });
  assert.ok(!near.has('babka'));
});

test('«Показать семью»: человек, дети и внуки — все с супругами; без родителей и братьев', () => {
  // Решение владельца 03.10 (№9): кнопка в боковой панели показывает детей и
  // внуков с их семьями. Режим `descendants`, корень — lineFor.
  const people = [...PEOPLE, { id: 'nevestka' }, { id: 'pravnuk' }];
  const rel = [
    ...REL,
    { id: 'd1', fromPersonId: 'syn', toPersonId: 'nevestka', type: 'spouse' },
    { id: 'd2', fromPersonId: 'vnuk', toPersonId: 'pravnuk', type: 'parent' }
  ];
  const shown = visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'descendants', genLimit: 2, genUp: 0, genDown: 2, anchorId: 'ya' });
  assert.deepEqual([...shown].sort(), ['nevestka', 'syn', 'vnuk', 'ya', 'zhena'].sort());
});
