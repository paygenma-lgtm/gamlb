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

const { visiblePersonIds, keepVisible, nextLineState, nextPillState, relationToLineRoot, DEFAULT_GEN_UP, DEFAULT_GEN_DOWN } = await import(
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

test('по умолчанию открытие: DEFAULT_GEN_UP = 3, DEFAULT_GEN_DOWN = 1', () => {
  assert.equal(DEFAULT_GEN_UP, 3);
  assert.equal(DEFAULT_GEN_DOWN, 1);
});

test('положение человека относительно корня: предок, потомок, сбоку', () => {
  assert.equal(relationToLineRoot(REL, 'ya', 'ded'), 'ancestor');
  assert.equal(relationToLineRoot(REL, 'ya', 'vnuk'), 'descendant');
  assert.equal(relationToLineRoot(REL, 'ya', 'brat'), 'other');
  assert.equal(relationToLineRoot(REL, 'ya', 'zhena'), 'other');
  assert.equal(relationToLineRoot(REL, 'ya', 'ya'), 'other');
  assert.equal(relationToLineRoot(REL, null, 'ded'), 'other');
});

test('пилюля предка: три поколения вверх от него, вниз ничего', () => {
  const next = nextPillState({ lineFor: 'ya', lineMode: 'line', genUp: 3, genDown: 1 }, 'ded', 'ancestor');
  assert.deepEqual(next, { lineFor: 'ded', lineMode: 'line', genUp: 3, genDown: 0 });
});

test('пилюля потомка: три поколения вниз от него, вверх ничего', () => {
  const next = nextPillState({ lineFor: 'ya', lineMode: 'line', genUp: 3, genDown: 1 }, 'syn', 'descendant');
  assert.deepEqual(next, { lineFor: 'syn', lineMode: 'line', genUp: 0, genDown: 3 });
});

test('пилюля брата или супруга: линия с глубиной по умолчанию', () => {
  const next = nextPillState({ lineFor: 'ya', lineMode: 'line', genUp: 0, genDown: 3 }, 'brat', 'other');
  assert.deepEqual(next, { lineFor: 'brat', lineMode: 'line', genUp: 3, genDown: 1 });
});

test('пилюля корня: сначала только семья, затем по одному поколению в обе стороны, после 5 — снова семья', () => {
  let state = { lineFor: 'ya', lineMode: 'line', genUp: 3, genDown: 1 };
  state = nextPillState(state, 'ya', 'other');
  assert.deepEqual(state, { lineFor: 'ya', lineMode: 'family', genUp: 0, genDown: 0 }, 'первый клик — только семья');
  for (let depth = 1; depth <= 5; depth += 1) {
    state = nextPillState(state, 'ya', 'other');
    assert.deepEqual(state, { lineFor: 'ya', lineMode: 'line', genUp: depth, genDown: depth }, 'по поколению в обе стороны');
  }
  state = nextPillState(state, 'ya', 'other');
  assert.deepEqual(state, { lineFor: 'ya', lineMode: 'family', genUp: 0, genDown: 0 }, 'после пятого деления — снова семья');
  // Чужая пилюля в любой момент выводит из цикла.
  const other = nextPillState(state, 'ded', 'ancestor');
  assert.deepEqual(other, { lineFor: 'ded', lineMode: 'line', genUp: 3, genDown: 0 });
});

test('ползунок, положение 1: прадед корня и все его потомки по всем ветвям, с супругами', () => {
  // Решение владельца 03.10 (№7): «1 положение ползунка показывает всех от
  // прадеда вниз». Каждое следующее положение — на поколение выше, 5 — от
  // самого дальнего предка. Режим ползунка — `clan`, положение — в genUp.
  const ids = ['praded', 'prababka', 'ded', 'babka', 'dedBrat', 'dedBratZhena', 'troyurodnyj', 'otec', 'mat', 'ya', 'zhena', 'syn', 'vnuk', 'dyadya', 'dvoyurodnyj'];
  const people = ids.map((id) => ({ id }));
  const rel = [
    ['parent', 'praded', 'ded'], ['parent', 'praded', 'dedBrat'],
    ['parent', 'dedBrat', 'troyurodnyj'],
    ['parent', 'ded', 'otec'], ['parent', 'ded', 'dyadya'],
    ['parent', 'dyadya', 'dvoyurodnyj'],
    ['parent', 'otec', 'ya'], ['parent', 'mat', 'ya'],
    ['parent', 'ya', 'syn'], ['parent', 'syn', 'vnuk'],
    ['spouse', 'praded', 'prababka'], ['spouse', 'ded', 'babka'],
    ['spouse', 'dedBrat', 'dedBratZhena'], ['spouse', 'otec', 'mat'], ['spouse', 'ya', 'zhena']
  ].map(([type, from, to], index) => ({ id: `c${index}`, fromPersonId: from, toPersonId: to, type }));
  const clan = (position) =>
    visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'clan', genLimit: position, genUp: position, genDown: position, anchorId: 'ya' });

  const first = clan(1);
  assert.deepEqual([...first].sort(), [...ids].sort(), 'от прадеда вниз видны все, вместе с супругами');

  // Над прадедом никого нет: положения выше показывают то же самое.
  assert.deepEqual([...clan(5)].sort(), [...first].sort());

  // Без прадеда (корень — отец): положение 1 упирается в самого дальнего
  // предка, какой есть: у отца прадеда нет, значит род начинается с praded.
  const fromFather = visiblePersonIds(people, rel, { lineFor: 'otec', lineMode: 'clan', genLimit: 1, genUp: 1, genDown: 1, anchorId: 'ya' });
  assert.ok(fromFather.has('praded') && fromFather.has('troyurodnyj') && fromFather.has('vnuk'));
});

test('ползунок — только линия фамилии: род матери, жены и бабушки не попадает ни в одном положении', () => {
  // Решение владельца 03.10 (исправление №7): «семейное древо — это показ
  // семьи по фамилии, всё остальное — в общем списке; другое направление —
  // только при выборе другой карточки». Подъём к прадеду — строго по отцам;
  // 2–5 — выше по той же линии. Род матери, жены и бабушки по отцу — нет.
  const sexes = {
    praprad: 'male', praded: 'male', ded: 'male', babka: 'female', babkaOtec: 'male', otec: 'male', mat: 'female',
    ya: 'male', zhena: 'female', matOtec: 'male', matMat: 'female', tetya: 'female', kuzen: 'male',
    test: 'male', svoyachenica: 'female', syn: 'male', dyadya: 'male'
  };
  const people = Object.entries(sexes).map(([id, sex]) => ({ id, sex }));
  const rel = [
    ['parent', 'praprad', 'praded'], ['parent', 'praded', 'ded'], ['parent', 'ded', 'otec'], ['parent', 'babka', 'otec'],
    ['parent', 'ded', 'dyadya'], ['parent', 'babkaOtec', 'babka'],
    ['parent', 'otec', 'ya'], ['parent', 'mat', 'ya'], ['parent', 'ya', 'syn'], ['parent', 'zhena', 'syn'],
    ['parent', 'matOtec', 'mat'], ['parent', 'matMat', 'mat'], ['parent', 'matOtec', 'tetya'], ['parent', 'tetya', 'kuzen'],
    ['parent', 'test', 'zhena'], ['parent', 'test', 'svoyachenica'],
    ['spouse', 'ded', 'babka'], ['spouse', 'otec', 'mat'], ['spouse', 'ya', 'zhena'], ['spouse', 'matOtec', 'matMat']
  ].map(([type, from, to], index) => ({ id: `b${index}`, fromPersonId: from, toPersonId: to, type }));
  const clan = (position) =>
    visiblePersonIds(people, rel, { lineFor: 'ya', lineMode: 'clan', genLimit: position, genUp: position, genDown: position, anchorId: 'ya' });

  for (const position of [1, 2, 3, 4, 5]) {
    const shown = clan(position);
    assert.ok(shown.has('praded') && shown.has('dyadya') && shown.has('syn'), `линия фамилии видна (${position})`);
    assert.ok(shown.has('mat') && shown.has('zhena') && shown.has('babka'), `жёны — рядом с мужьями (${position})`);
    for (const stranger of ['matOtec', 'matMat', 'tetya', 'kuzen', 'test', 'svoyachenica', 'babkaOtec']) {
      assert.ok(!shown.has(stranger), `${stranger} — чужая линия, не на дереве (${position})`);
    }
  }
  assert.ok(!clan(1).has('praprad'), '1 — от прадеда, прапрадед выше');
  assert.ok(clan(2).has('praprad'), '2 — на поколение выше по отцам');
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

test('пилюля главного лица сразу после открытия: первый клик — только семья', () => {
  // Замечание владельца 03.10 (№3): при открытии дерева корень линии в
  // хранилище пуст (lineFor = null), им считается главное лицо. Первый клик
  // по его пилюле давал ту же линию 3 вверх / 1 вниз — на экране ничего не
  // менялось, и только второй клик сворачивал до семьи.
  const opened = { lineFor: null, lineMode: 'line', genUp: DEFAULT_GEN_UP, genDown: DEFAULT_GEN_DOWN };
  const next = nextPillState(opened, 'ya', 'other', 'ya');
  assert.deepEqual(next, { lineFor: 'ya', lineMode: 'family', genUp: 0, genDown: 0 });
  // Пилюли остальных при пустом корне ведут себя как прежде.
  assert.deepEqual(nextPillState(opened, 'ded', 'ancestor', 'ya'), { lineFor: 'ded', lineMode: 'line', genUp: 3, genDown: 0 });
  assert.deepEqual(nextPillState(opened, 'brat', 'other', 'ya'), { lineFor: 'brat', lineMode: 'line', genUp: 3, genDown: 1 });
});

test('пилюля главного лица из режима «род» (открытие): первый клик — только семья', async () => {
  // Решение владельца 03.10: дерево открывается в режиме «род», и первый
  // щелчок по пилюле главного лица должен, как и прежде, оставить семью,
  // а не раскрывать линию на 2 поколения (род 1/1 симметричен).
  const { OPEN_STATE } = await import(`file://${join(outDir, 'visibility.js')}`);
  const opened = { lineFor: null, ...OPEN_STATE };
  assert.deepEqual(nextPillState(opened, 'ya', 'other', 'ya'), { lineFor: 'ya', lineMode: 'family', genUp: 0, genDown: 0 });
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
