import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { relationCandidates, loadRelationTable, parseTypeId, typeWordKeys, RELATION_TABLE_PATH, MAX_CANDIDATES } from '../src/dnaRelationCandidates.js';
import { relationWordEntries } from '../../web/src/relationWords.js';

// Маленькая таблица: 40 сМ — первая строка. Типы: 0 — двоюродные, 1 — дядя или племянник, 2 — половинные двоюродные, 3 — третьи двоюродные.
const table = {
  meta: { firstCm: 40, binCm: 1 },
  types: ['full-2-2', 'full-1-2', 'half-2-2', 'full-4-4'],
  rows: [
    [0, 620, 1, 210, 2, 100, 3, 70],          // 40 сМ
    [0, 500, 1, 400],                         // 41 сМ: остальные 100 — «другое»
    [0, 5, 1, 4],                             // 42 сМ: все менее 1 % — вариантов нет
    []                                        // 43 сМ: данных нет
  ]
};

test('варианты: не более трёх, проценты целые, вместе с «другим» ровно 100', () => {
  const r = relationCandidates(40, table);
  assert.equal(r.items.length, MAX_CANDIDATES);
  assert.deepEqual(r.items.map(i => i.id), ['full-2-2', 'full-1-2', 'half-2-2']);
  assert.ok(r.items.every(i => Number.isInteger(i.percent)));
  assert.equal(r.items.reduce((s, i) => s + i.percent, 0) + r.other_percent, 100);
  assert.deepEqual(r.items.map(i => i.percent), [62, 21, 10]);
  assert.equal(r.other_percent, 7);
  assert.equal(r.items[2].half, true);
  assert.equal(r.items[0].half, false);
  assert.equal(r.min_cm, 40);
});

test('варианты: меньше трёх, остаток — «другое»; доли менее 1 % не показываются; пустая строка и граница — null', () => {
  const r = relationCandidates(41.7, table);
  assert.deepEqual(r.items.map(i => [i.id, i.percent]), [['full-2-2', 50], ['full-1-2', 40]]);
  assert.equal(r.other_percent, 10);
  assert.equal(relationCandidates(42, table), null);
  assert.equal(relationCandidates(43, table), null);
  assert.equal(relationCandidates(39.9, table), null);
  assert.equal(relationCandidates(0, table), null);
  assert.equal(relationCandidates(null, table), null);
  assert.equal(relationCandidates('abc', table), null);
  assert.equal(relationCandidates(NaN, table), null);
  assert.equal(relationCandidates(500, table), null);          // выше таблицы берётся последняя строка — она пустая
  assert.equal(relationCandidates(100, null), null);
});

test('проценты округляются так, что сумма всегда 100', () => {
  const t = { meta: { firstCm: 0, binCm: 1 }, types: ['full-2-2', 'full-1-2', 'half-2-2'], rows: [[0, 334, 1, 333, 2, 333]] };
  const r = relationCandidates(0, t);
  assert.equal(r.items.reduce((s, i) => s + i.percent, 0) + r.other_percent, 100);
});

test('слова типа: оба направления для дяди и племянника, одно для двоюродных, прямая линия', () => {
  assert.deepEqual(typeWordKeys(parseTypeId('full-1-1')), ['rel-sibling']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-2-2')), ['rel-cousin']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-3-3')), ['rel-second-cousin']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-1-2')), ['rel-uncle-aunt', 'rel-nephew-niece']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-1-3')), ['rel-great-uncle-aunt', 'rel-great-nephew-niece']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-2-3')), ['rel-cousin-uncle-aunt', 'rel-cousin-nephew-niece']);
  assert.deepEqual(typeWordKeys(parseTypeId('full-2-4')), ['rel-cousin-1-older-2', 'rel-cousin-1-younger-2']);
  assert.deepEqual(typeWordKeys(parseTypeId('anc-0-2')), ['rel-grandparent', 'rel-grandchild']);
  assert.deepEqual(typeWordKeys(parseTypeId('anc-0-5')), ['rel-ancestor-5', 'rel-descendant-5']);
  assert.equal(parseTypeId('мусор'), null);
  assert.equal(parseTypeId('full-1'), null);
});

test('собранная таблица: формат, все типы разбираются, все слова есть во всех трёх языках', () => {
  assert.ok(fs.existsSync(RELATION_TABLE_PATH), 'нет apps/api/data/relationship-probabilities.json');
  const real = loadRelationTable();
  assert.ok(real, 'таблица не прочитана');
  assert.equal(real.meta.firstCm, 40);
  assert.equal(real.meta.binCm, 1);
  assert.ok(real.rows.length > 3000);
  const i18n = fs.readFileSync(new URL('../../web/src/i18n.jsx', import.meta.url), 'utf8');
  const dict = { de: relationWordEntries('de'), en: relationWordEntries('en'), ru: relationWordEntries('ru') };
  for (const id of real.types) {
    const t = parseTypeId(id);
    assert.ok(t, id);
    for (const key of typeWordKeys(t)) {
      assert.match(key, /^rel-/, id);
      for (const lang of ['de', 'en', 'ru']) assert.ok(dict[lang][key] || i18n.includes(`'${key}'`), `${id}: нет «${key}» (${lang})`);
    }
  }
  for (const row of real.rows) {
    assert.equal(row.length % 2, 0);
    let sum = 0;
    for (let i = 0; i < row.length; i += 2) { assert.ok(Number.isInteger(row[i]) && row[i] >= 0 && row[i] < real.types.length); sum += row[i + 1]; }
    assert.ok(sum <= 1005, 'сумма долей ' + sum);
  }
});

test('собранная таблица: в нужных местах побеждают ожидаемые типы', () => {
  const at = cm => { const r = relationCandidates(cm); return r && r.items[0]; };
  // Диапазоны сверены с опубликованными средними (Shared cM Project 4.0): родитель и ребёнок около 3500, двоюродные около 850.
  assert.equal(at(3535).id, 'anc-0-1');
  assert.ok(['full-1-1'].includes(at(2600).id), 'брат или сестра около 2600: ' + (at(2600) && at(2600).id));
  assert.ok(['full-2-2', 'full-1-3', 'half-1-2'].includes(at(856).id), 'около 856 сМ: ' + at(856).id);
  assert.ok(['anc-0-2', 'full-1-2', 'half-1-1'].includes(at(1766).id), 'около 1766 сМ: ' + at(1766).id);
  assert.ok(at(60), 'на 60 сМ варианты есть');
  assert.ok(relationCandidates(60).items.reduce((s, i) => s + i.percent, 0) + relationCandidates(60).other_percent === 100);
});
