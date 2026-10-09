// Пилюля по образцу MyHeritage (решение владельца 09.10.2026).
//
// Образец — снимки владельца с его дерева на MyHeritage 09.10: цепочка
// Jacob Cornelius → Jacob Jacob → Heinrich Jacob → Peter Heinrich → Johann
// Peter и снимки ползунка 1–5. Правила владельца:
//   - щелчок по пилюле ставит человека в центр; на положении 1 на экране
//     только его семья: родители, братья и сёстры (без супругов и детей),
//     он с супругом, его дети (без супругов);
//   - пилюля работает на любом положении ползунка и его не двигает;
//   - пилюля только у людей с супругом — у мужа и у жены; у центра её нет;
//   - поиск и стрелка ⌃ «Альбома» ставят человека в центр так же.
//
// Люди — те же, что в дереве владельца на GAMLB.
//
// Запуск: node --test apps/web-tree/tests/pill-family.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-pill-family-'));
const source = readFileSync(new URL('../src/widgets/tree-canvas/model/visibility.ts', import.meta.url), 'utf8');
writeFileSync(
  join(outDir, 'visibility.js'),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText
);

const visibility = await import(`file://${join(outDir, 'visibility.js')}`);
const { visiblePersonIds, nextPillState, OPEN_STATE } = visibility;

const SEX = {
  heinrich: 'male', susanna: 'female',
  peter1911: 'male', helena: 'female', jacob1955: 'male',
  johann1939: 'male', alexandra: 'female',
  peter1961: 'male', johann1964: 'male', swetlana: 'female',
  gennadi: 'male', elena: 'female', juri: 'male',
  ilja: 'male', taisia: 'female', dennis: 'male', viktoria: 'female', evelyn: 'female'
};
const PEOPLE = Object.entries(SEX).map(([id, sex]) => ({ id, sex }));

// Как в базе владельца: Helena записана женой Peter 1911, но не матерью
// Johann (решение 03.10 «муж и жена — родители» показывает её рядом с мужем).
const REL = [
  ['parent', 'heinrich', 'peter1911'], ['spouse', 'heinrich', 'susanna'],
  ['parent', 'peter1911', 'johann1939'], ['parent', 'peter1911', 'jacob1955'], ['spouse', 'peter1911', 'helena'],
  ['parent', 'johann1939', 'gennadi'], ['parent', 'alexandra', 'gennadi'],
  ['parent', 'johann1939', 'peter1961'], ['parent', 'alexandra', 'peter1961'],
  ['parent', 'johann1939', 'johann1964'], ['parent', 'alexandra', 'johann1964'],
  ['spouse', 'johann1939', 'alexandra'], ['spouse', 'johann1964', 'swetlana'],
  ['spouse', 'gennadi', 'elena'], ['parent', 'juri', 'elena'],
  ['parent', 'gennadi', 'ilja'], ['parent', 'elena', 'ilja'],
  ['parent', 'gennadi', 'dennis'], ['parent', 'elena', 'dennis'],
  ['parent', 'gennadi', 'viktoria'], ['parent', 'elena', 'viktoria'],
  ['parent', 'gennadi', 'evelyn'], ['parent', 'elena', 'evelyn'],
  ['spouse', 'ilja', 'taisia']
].map(([type, from, to], index) => ({ id: `r${index}`, fromPersonId: from, toPersonId: to, type }));

const START = { lineFor: null, ...OPEN_STATE };

function onScreen(state) {
  return [...visiblePersonIds(PEOPLE, REL, { ...state, genLimit: state.genUp, anchorId: 'gennadi' })].sort();
}

const GENNADI_FAMILY = ['johann1939', 'alexandra', 'peter1961', 'johann1964', 'gennadi', 'elena', 'ilja', 'dennis', 'viktoria', 'evelyn'].sort();

test('стартовый вид — семья Gennadi, как на фото владельца', () => {
  assert.deepEqual(onScreen(START), GENNADI_FAMILY);
});

test('положение 1: у братьев и детей центра супругов нет', () => {
  const shown = onScreen(START);
  assert.ok(!shown.includes('swetlana'), 'жена брата Johann 1964 не показана');
  assert.ok(!shown.includes('taisia'), 'жена сына Ilja не показана');
});

test('цепочка пилюль Johann 1939 → Peter 1911 → Heinrich: каждый раз семья нового центра', () => {
  let state = nextPillState(START, 'johann1939');
  assert.deepEqual(state, { lineFor: 'johann1939', lineMode: 'clan', genUp: 1, genDown: 1 });
  assert.deepEqual(
    onScreen(state),
    ['peter1911', 'helena', 'jacob1955', 'johann1939', 'alexandra', 'peter1961', 'johann1964', 'gennadi'].sort(),
    'Johann: родители, брат, он с женой, сыновья — без Елены и внуков'
  );

  state = nextPillState(state, 'peter1911');
  assert.deepEqual(
    onScreen(state),
    ['heinrich', 'susanna', 'peter1911', 'helena', 'johann1939', 'jacob1955'].sort(),
    'Peter 1911: родители, он с женой, сыновья — без Alexandra'
  );

  state = nextPillState(state, 'heinrich');
  assert.deepEqual(onScreen(state), ['heinrich', 'susanna', 'peter1911'].sort(), 'Heinrich: он с женой и сын');
});

test('выбран Dennis, щелчок по пилюле Gennadi: дети на месте', () => {
  const dennisLine = { lineFor: 'dennis', lineMode: 'clan', genUp: 1, genDown: 1 };
  const state = nextPillState(dennisLine, 'gennadi');
  assert.deepEqual(onScreen(state), GENNADI_FAMILY);
});

test('три щелчка подряд — один и тот же вид, ползунок не уходит в 0', () => {
  const once = nextPillState(START, 'johann1939');
  const twice = nextPillState(once, 'johann1939');
  const thrice = nextPillState(twice, 'johann1939');
  assert.deepEqual(twice, once);
  assert.deepEqual(thrice, once);
});

test('пилюля на положении 3: человек в центре, ползунок остаётся на 3', () => {
  const atThree = { lineFor: 'gennadi', lineMode: 'clan', genUp: 3, genDown: 3 };
  assert.deepEqual(nextPillState(atThree, 'johann1939'), { lineFor: 'johann1939', lineMode: 'clan', genUp: 3, genDown: 3 });
});

test('после «Показать семью» пилюля даёт положение 1', () => {
  const family = { lineFor: 'gennadi', lineMode: 'descendants', genUp: 0, genDown: 2 };
  assert.deepEqual(nextPillState(family, 'ilja'), { lineFor: 'ilja', lineMode: 'clan', genUp: 1, genDown: 1 });
});

test('пилюля супруга: в центре жена со своей семьёй', () => {
  const state = nextPillState(START, 'elena');
  const shown = onScreen(state);
  assert.ok(shown.includes('juri'), 'отец Елены появился');
  assert.ok(shown.includes('gennadi') && shown.includes('ilja'), 'муж и дети остаются');
  assert.ok(!shown.includes('johann1939'), 'родители мужа ушли');
});

test('пилюля только у людей с супругом, у центра её нет', () => {
  const pills = visibility.pillPersonIds(REL, 'gennadi');
  for (const id of ['johann1939', 'alexandra', 'elena', 'ilja', 'johann1964', 'peter1911', 'helena']) {
    assert.ok(pills.has(id), `у ${id} есть супруг — пилюля есть`);
  }
  for (const id of ['gennadi', 'dennis', 'viktoria', 'evelyn', 'peter1961', 'jacob1955']) {
    assert.ok(!pills.has(id), `у ${id} пилюли нет`);
  }
});

test('холст показывает пилюлю по pillPersonIds, а не по наличию родни', () => {
  const hook = readFileSync(new URL('../src/widgets/tree-canvas/model/useFamilyTree.ts', import.meta.url), 'utf8');
  assert.match(hook, /pillPersonIds\(relationships, lineRoot\)/);
  assert.match(hook, /hasPills: withPill\.has\(entry\.node\.person\.id\)/);
});

test('поиск и стрелка ⌃ «Альбома» ставят человека в центр по тому же правилу', () => {
  const store = readFileSync(new URL('../src/shared/model/treeStore.ts', import.meta.url), 'utf8');
  const focus = store.slice(store.indexOf('focusPerson: (personId) =>'), store.indexOf('showFamily: (id) =>'));
  assert.match(focus, /nextPillState\(/, 'поиск — по правилу пилюли');
  const arrow = store.slice(store.indexOf('pressAlbumArrow: (personId, direction) =>'));
  assert.match(arrow, /direction === 'up'\s*\? nextPillState\(/, 'стрелка ⌃ — по правилу пилюли');
  assert.doesNotMatch(store, /focusState/, 'старое правило «3 вверх и 1 вниз» не осталось');
});
