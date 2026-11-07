import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationKeyFromPath, halfSiblingSide, parentsByChildMap, loadRelationKeys, relationKeyBetween } from '../src/treeTools.js';
import { getDb } from '../src/db.js';

// Пул к базе не подключается: запросы подменены, как в relation-graph.test.mjs.
process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:1/test';

// Единокровные (общий отец) и единоутробные (общая мать) братья и сёстры.
// Слово «половинное» ставится только когда общий родитель ровно один, у каждого из двоих записан ещё
// один другой родитель и известен пол общего родителя; иначе остаётся обычное слово (дерево неполное).
const names = ['F', 'M', 'N', 'O', 'P', 'X', 'Y', 'Z', 'U', 'Q', 'S'];
const ids = Object.fromEntries(names.map((n, i) => [n, `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`]));
const parent = (p, c) => ({ relation_type: 'parent', from_person_id: ids[p], to_person_id: ids[c] });
const SEX = { F: 'male', M: 'female', N: 'female', O: 'male', P: 'female', X: 'male', Y: 'female', Z: 'male', U: null, Q: 'female', S: 'male' };

function mockDb(t, rels) {
  const counter = { queries: 0 };
  t.mock.method(getDb(), 'query', async (sql) => {
    counter.queries++;
    if (sql.includes('from relationships')) return { rows: rels };
    if (sql.includes('from persons')) return { rows: names.map((n) => ({ id: ids[n], sex: SEX[n] })) };
    throw new Error('Unexpected query: ' + sql);
  });
  return counter;
}

test('relationKeyFromPath: шесть новых ключей только при пути вверх-вниз и признаке половинности', () => {
  const k = (half, last) => relationKeyFromPath(['up', 'down'], ['male', 'male', last], half);
  assert.equal(k('paternal', 'male'), 'rel-half-brother-paternal');
  assert.equal(k('paternal', 'female'), 'rel-half-sister-paternal');
  assert.equal(k('paternal', null), 'rel-half-sibling-paternal');
  assert.equal(k('maternal', 'male'), 'rel-half-brother-maternal');
  assert.equal(k('maternal', 'female'), 'rel-half-sister-maternal');
  assert.equal(k('maternal', null), 'rel-half-sibling-maternal');
  // Без признака и с null слово прежнее.
  assert.equal(k(null, 'male'), 'rel-brother');
  assert.equal(relationKeyFromPath(['up', 'down'], ['male', 'male', 'female']), 'rel-sister');
  assert.equal(relationKeyFromPath(['up', 'down'], ['male', 'male', 'x']), 'rel-sibling');
  // Признак не действует на другие формы пути.
  assert.equal(relationKeyFromPath(['up', 'up', 'down'], ['male', 'male', 'male', 'male'], 'paternal'), 'rel-uncle');
  assert.equal(relationKeyFromPath(['up'], ['male', 'male'], 'paternal'), 'rel-father');
  assert.equal(relationKeyFromPath(['up', 'down', 'spouse'], ['male', 'male', 'male', 'female'], 'paternal'), 'rel-brothers-wife');
  assert.equal(relationKeyFromPath(['up', 'spouse', 'down'], ['male', 'male', 'female', 'male'], 'maternal'), 'rel-relative');
});

test('halfSiblingSide: сторона по полу общего родителя при полных данных', () => {
  // X и Y: общий отец F, у X ещё мать M, у Y ещё мать N.
  const byChild = parentsByChildMap([parent('F', 'X'), parent('M', 'X'), parent('F', 'Y'), parent('N', 'Y')]);
  assert.equal(halfSiblingSide(byChild, ids.X, ids.Y, ids.F, 'male'), 'paternal');
  // X и Z: общая мать M, у Z ещё отец O.
  const byChild2 = parentsByChildMap([parent('F', 'X'), parent('M', 'X'), parent('M', 'Z'), parent('O', 'Z')]);
  assert.equal(halfSiblingSide(byChild2, ids.X, ids.Z, ids.M, 'female'), 'maternal');
  // Порядок аргументов не важен.
  assert.equal(halfSiblingSide(byChild2, ids.Z, ids.X, ids.M, 'female'), 'maternal');
});

test('halfSiblingSide: неполные данные, полные братья, неизвестный пол и повторы', () => {
  const side = (rels, from, to, shared, sex) => halfSiblingSide(parentsByChildMap(rels), ids[from], ids[to], ids[shared], sex);
  // Записан один родитель у каждого — второго нет: не выдумываем.
  assert.equal(side([parent('F', 'X'), parent('F', 'Y')], 'X', 'Y', 'F', 'male'), null);
  // Второй родитель записан только у одного из двоих.
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('F', 'Y')], 'X', 'Y', 'F', 'male'), null);
  assert.equal(side([parent('F', 'X'), parent('F', 'Y'), parent('N', 'Y')], 'X', 'Y', 'F', 'male'), null);
  // Пол общего родителя неизвестен.
  const full = [parent('U', 'X'), parent('M', 'X'), parent('U', 'Y'), parent('N', 'Y')];
  assert.equal(side(full, 'X', 'Y', 'U', null), null);
  assert.equal(side(full, 'X', 'Y', 'U', 'unknown'), null);
  // Два общих родителя — полные.
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('F', 'Y'), parent('M', 'Y')], 'X', 'Y', 'F', 'male'), null);
  // Два общих родителя одного пола — тоже полные.
  assert.equal(side([parent('F', 'X'), parent('O', 'X'), parent('F', 'Y'), parent('O', 'Y')], 'X', 'Y', 'F', 'male'), null);
  // Повтор одинаковой связи не создаёт второго родителя.
  assert.equal(side([parent('F', 'X'), parent('F', 'X'), parent('F', 'Y'), parent('N', 'Y')], 'X', 'Y', 'F', 'male'), null);
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('M', 'X'), parent('F', 'Y'), parent('N', 'Y'), parent('N', 'Y')], 'X', 'Y', 'F', 'male'), 'paternal');
  // Три записанных родителя у одного: общий один, у другого есть ещё — половинное.
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('O', 'X'), parent('F', 'Y'), parent('N', 'Y')], 'X', 'Y', 'F', 'male'), 'paternal');
  // Три и три, из них два общих — полные.
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('O', 'X'), parent('F', 'Y'), parent('M', 'Y'), parent('N', 'Y')], 'X', 'Y', 'F', 'male'), null);
  // Общий родитель не тот, что передан.
  assert.equal(side([parent('F', 'X'), parent('M', 'X'), parent('F', 'Y'), parent('N', 'Y')], 'X', 'Y', 'Q', 'female'), null);
  // Нет связей совсем.
  assert.equal(halfSiblingSide(new Map(), ids.X, ids.Y, ids.F, 'male'), null);
});

test('loadRelationKeys и relationKeyBetween: половинные слова, два запроса, прочее без изменений', async (t) => {
  // X: отец F и мать M. Y: отец F и мать N (единокровная). Z: мать M и отец O (единоутробный).
  // P: отец F, второй родитель не записан. U: пол неизвестен, отец F и мать Q. S: отец F и мать M (полный).
  const rels = [
    parent('F', 'X'), parent('M', 'X'),
    parent('F', 'Y'), parent('N', 'Y'),
    parent('M', 'Z'), parent('O', 'Z'),
    parent('F', 'P'),
    parent('F', 'U'), parent('Q', 'U'),
    parent('F', 'S'), parent('M', 'S')
  ];
  const counter = mockDb(t, rels);
  const keyFor = await loadRelationKeys('tree', ids.X);
  const got = Object.fromEntries(names.map((n) => [n, keyFor(ids[n])]));
  assert.equal(counter.queries, 2);
  assert.equal(got.Y, 'rel-half-sister-paternal');
  assert.equal(got.Z, 'rel-half-brother-maternal');
  assert.equal(got.P, 'rel-sister', 'у P второй родитель не записан — неполное дерево, обычное слово');
  assert.equal(got.U, 'rel-half-sibling-paternal', 'пол человека неизвестен — «брат или сестра», но сторона известна');
  assert.equal(got.S, 'rel-brother', 'два общих родителя — полный брат');
  assert.equal(got.F, 'rel-father');
  assert.equal(got.M, 'rel-mother');
  for (let i = 0; i < 20; i++) keyFor(ids.Y);
  assert.equal(counter.queries, 2);
});

test('relationKeyBetween: те же слова, что loadRelationKeys, и тоже два запроса', async (t) => {
  const rels = [parent('F', 'X'), parent('M', 'X'), parent('F', 'Y'), parent('N', 'Y'), parent('M', 'Z'), parent('O', 'Z')];
  const counter = mockDb(t, rels);
  assert.equal(await relationKeyBetween('tree', ids.X, ids.Y), 'rel-half-sister-paternal');
  assert.equal(counter.queries, 2);
  assert.equal(await relationKeyBetween('tree', ids.Y, ids.X), 'rel-half-brother-paternal');
  assert.equal(await relationKeyBetween('tree', ids.X, ids.Z), 'rel-half-brother-maternal');
  assert.equal(await relationKeyBetween('tree', ids.Z, ids.X), 'rel-half-brother-maternal');
  assert.equal(await relationKeyBetween('tree', ids.X, ids.X), null);
});

test('родство через общего предка выше и сводные по браку не получают половинных слов', async (t) => {
  // Двоюродные: у X отец F, у F отец G; у Y мать N, у N... — обычный дядя/двоюродный путь не меняется.
  const rels = [parent('F', 'X'), parent('M', 'X'), parent('O', 'F'), parent('O', 'N'), parent('N', 'Y'), parent('P', 'Y')];
  mockDb(t, rels);
  assert.equal(await relationKeyBetween('tree', ids.X, ids.Y), 'rel-cousin');
  // Сводные по браку: родитель X женат на родителе Y — это не общий родитель, слово не половинное.
  const step = [parent('F', 'X'), parent('N', 'Y'), { relation_type: 'spouse', from_person_id: ids.F, to_person_id: ids.N }];
  const byChild = parentsByChildMap(step);
  assert.equal(halfSiblingSide(byChild, ids.X, ids.Y, ids.F, 'male'), null);
  assert.equal(relationKeyFromPath(['up', 'spouse', 'down'], ['male', 'male', 'female', 'female']), 'rel-relative');
});
