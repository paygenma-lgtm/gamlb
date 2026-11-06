import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relationshipTypes, defText, parseSampleId, targetPair, pairTotal, binOf, expectedCount, MAX_DEPTH, MAP_LENGTH_RATIO } from '../../../ops/relationship-model/model.mjs';
import { smoothDensity, buildTable, sumChunks, DEFAULT_PARAMS } from '../../../ops/relationship-model/table.mjs';

const byId = id => relationshipTypes().find(t => t.id === id);

test('типы: восемь прямых линий, по 36 полных и половинных пар до восьмого колена, имена различны и состоят из букв', () => {
  const types = relationshipTypes();
  assert.equal(types.length, MAX_DEPTH + 2 * (MAX_DEPTH * (MAX_DEPTH + 1) / 2));
  assert.equal(new Set(types.map(t => t.id)).size, types.length);
  assert.equal(new Set(types.map(t => t.name)).size, types.length);
  for (const t of types) assert.match(t.name, /^[A-Za-z]+$/);
  for (const t of types) assert.ok(t.u <= t.d && t.d >= 1 && t.d <= MAX_DEPTH);
});

test('описания родословных: брат или сестра, двоюродные, дядя, дядя по одному родителю, прямая линия', () => {
  assert.equal(defText(byId('full-1-1'), 10), `def ${byId('full-1-1').name} 10 2\n2 1 2\n`);
  assert.equal(defText(byId('half-1-1'), 10), `def ${byId('half-1-1').name} 10 2\n2 1 2 1:1 2:1\n`);
  assert.equal(defText(byId('full-2-2'), 5), `def ${byId('full-2-2').name} 5 3\n3 1\n`);
  assert.equal(defText(byId('half-2-2'), 5), `def ${byId('half-2-2').name} 5 3\n2 0 2 1:1 2:1\n3 1\n`);
  assert.equal(defText(byId('full-1-2'), 5), `def ${byId('full-1-2').name} 5 3\n2 1 2 1n\n3 1 1\n`);
  assert.equal(defText(byId('half-1-2'), 5), `def ${byId('half-1-2').name} 5 3\n2 1 2 1:1 2:1 1n\n3 1 1\n`);
  // двоюродный, на два колена старше: ветвь 2 не продолжается, потомок ветви 1 печатается в поколении d + 1
  assert.equal(defText(byId('full-2-4'), 5), `def ${byId('full-2-4').name} 5 5\n3 1 2 1n\n4 0 1\n5 1 1\n`);
  assert.equal(defText(byId('anc-0-3'), 5), `def ${byId('anc-0-3').name} 5 4\n1 1\n2 0 1\n4 1 1\n`);
});

test('пара для подсчёта: идентификаторы в def-выводе ped-sim и разбор', () => {
  assert.deepEqual(targetPair({ ...byId('full-2-2') }, 7), [`${byId('full-2-2').name}7_g3-b1-i1`, `${byId('full-2-2').name}7_g3-b2-i1`]);
  assert.deepEqual(targetPair(byId('full-1-3'), 2), [`${byId('full-1-3').name}2_g2-b2-i1`, `${byId('full-1-3').name}2_g4-b1-i1`]);
  assert.deepEqual(targetPair(byId('anc-0-2'), 1), [`${byId('anc-0-2').name}1_g1-b1-i1`, `${byId('anc-0-2').name}1_g3-b1-i1`]);
  assert.deepEqual(parseSampleId('Tab12_g3-b2-i1'), { name: 'Tab', copy: 12, gen: 3, branch: 2, role: 'i', num: 1 });
  assert.equal(parseSampleId('что-то'), null);
});

test('сумма сМ пары: соседние участки IBD1 и IBD2 объединяются, короче 7 сМ отбрасывается, хромосомы раздельно', () => {
  const r = pairTotal([
    { chr: '1', start: 10, end: 14 }, { chr: '1', start: 14, end: 20 },     // IBD1 + IBD2 вплотную: один участок 10 сМ
    { chr: '1', start: 50, end: 56.9 },                                     // 6,9 сМ — отброшен
    { chr: '2', start: 5, end: 12 },                                        // ровно 7 сМ — остаётся
    { chr: '2', start: 30, end: 40 }, { chr: '2', start: 35, end: 45 }      // перекрытие: один участок 15 сМ
  ]);
  assert.equal(r.totalCm, 10 + 7 + 15);
  assert.equal(r.count, 3);
  assert.equal(r.largestCm, 15);
  assert.deepEqual(pairTotal([]), { totalCm: 0, count: 0, largestCm: 0 });
  // порядок входа не влияет
  assert.equal(pairTotal([{ chr: '1', start: 14, end: 20 }, { chr: '1', start: 10, end: 14 }]).totalCm, 10);
});

test('корзины и отношение длин карт', () => {
  assert.equal(binOf(0), 0); assert.equal(binOf(40.9), 40); assert.equal(binOf(99999), 3800);
  assert.ok(MAP_LENGTH_RATIO > 1.05 && MAP_LENGTH_RATIO < 1.07);
});

test('ожидаемое число родственников: брат или сестра, двоюродные, дядя и племянник вместе, прямая линия, половинные', () => {
  const p = { childrenPerCouple: 2.5, otherPartnerChildrenPerAncestor: 0.2 };
  assert.equal(expectedCount(byId('full-1-1'), p), 1.5);
  assert.equal(expectedCount(byId('full-2-2'), p), 7.5);
  assert.equal(expectedCount(byId('full-3-3'), p), 37.5);                    // каждая ступень — в 5 раз
  assert.equal(expectedCount(byId('full-1-2'), p), 1.5 * 2.5 + 2 * 1.5);     // племянники 3,75 и дяди/тёти 3
  assert.equal(expectedCount(byId('anc-0-2'), p), 4 + 6.25);
  assert.equal(expectedCount(byId('half-1-1'), p), 2 * 0.2);
  for (const t of relationshipTypes()) assert.equal(expectedCount(t, p) > 0, t.d - t.u <= 2, t.id);
});

test('сглаживание: масса сохраняется примерно, ширина растёт с сМ, пустая гистограмма остаётся нулевой', () => {
  const bins = new Array(3801).fill(0);
  bins[800] = 1000;
  const f = smoothDensity(bins, 1000);
  const mass = f.reduce((s, v) => s + v, 0);
  assert.ok(mass > 0.9 && mass < 1.1, 'масса ' + mass);
  assert.ok(f[800] < 1 && f[800] > 0);
  assert.ok(f[780] > 0 && f[700] === 0);
  assert.ok(smoothDensity(new Array(3801).fill(0), 10).every(v => v === 0));
});

test('таблица: доли в корзине в сумме не выше 1000, ближайший тип побеждает, пустые корзины — пустые строки', () => {
  const mk = (center, copies = 1000) => { const bins = new Array(3801).fill(0); for (let i = -5; i <= 5; i++) bins[center + i] = copies / 11; return { copies, bins, sumCm: center * copies, segments: 0 }; };
  const hist = { 'full-2-2': mk(850), 'half-1-2': mk(850), 'full-3-3': mk(230), 'anc-0-1': mk(3500) };
  const table = buildTable(hist, { ...DEFAULT_PARAMS });
  assert.deepEqual(table.types, ['anc-0-1', 'full-2-2', 'full-3-3', 'half-1-2']);
  assert.equal(table.meta.firstCm, 40);
  const row = x => table.rows[x - table.meta.firstCm];
  assert.deepEqual(row(100), []);
  const at850 = row(850);
  assert.ok(at850.length > 0 && at850.length % 2 === 0);
  let sum = 0; for (let i = 1; i < at850.length; i += 2) sum += at850[i];
  assert.ok(sum >= 995 && sum <= 1005, 'сумма ' + sum);
  assert.equal(table.types[at850[0]], 'full-2-2');   // двоюродные в десятки раз многочисленнее половинных дядь
  assert.equal(table.types[row(230)[0]], 'full-3-3');
  assert.equal(table.types[row(3500)[0]], 'anc-0-1');
});

test('сложение порций', () => {
  const a = { copies: 10, bins: [1, 2, 3], sumCm: 5, segments: 2 }, b = { copies: 20, bins: [4, 0, 1], sumCm: 7, segments: 3 };
  assert.deepEqual(sumChunks([a, b]), { copies: 30, bins: [5, 2, 4], sumCm: 12, segments: 5 });
});
