import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATCH_GROUPS, MATCH_PAGE_MAX, relationGroupOfKey, matchGroupOf, parseMatchesQuery, selectMatches } from '../src/dnaMatchView.js';
import { relationGroupOfKey as webGroupOfKey, RELATION_GROUPS } from '../../web/src/features/dna/dnaModel.js';
import { relationKeyFromPath } from '../src/treeTools.js';

test('группы сервера и клиента одни и те же', () => {
  assert.deepEqual(MATCH_GROUPS, RELATION_GROUPS);
});

test('группа каждого ключа родства до десяти колен на сервере совпадает с клиентской', () => {
  const SEX = { m: 'male', f: 'female', n: null };
  const keys = new Set();
  for (let u = 0; u <= 10; u++) for (let d = 0; d <= 10; d++) {
    if (u + d === 0) continue;
    const kinds = [...Array(u).fill('up'), ...Array(d).fill('down')];
    for (const last of ['m', 'f', 'n']) keys.add(relationKeyFromPath(kinds, [...('m'.repeat(u + d) + last)].map(c => SEX[c])));
  }
  for (const k of ['dna-rel-parent-child', 'dna-rel-sibling', 'dna-rel-close', 'dna-rel-first-cousin', 'dna-rel-second-cousin', 'dna-rel-third-cousin', 'dna-rel-distant', 'dna-rel-remote', 'rel-husband', 'rel-son-in-law', null, 'что-то-другое']) keys.add(k);
  for (const k of keys) assert.equal(relationGroupOfKey(k), webGroupOfKey(k), String(k));
});

test('группы новых степеней: прадеды, двоюродные дяди и племянники — расширенная семья, дальше — дальние', () => {
  assert.equal(relationGroupOfKey('rel-great-grandfather'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-great-nephew'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-cousin-uncle'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-cousin-nephew-niece'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-cousin'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-cousin-1-older-2'), 'cousin1');
  assert.equal(relationGroupOfKey('rel-second-cousin'), 'cousin2');
  assert.equal(relationGroupOfKey('rel-cousin-2-younger-1'), 'cousin2');
  assert.equal(relationGroupOfKey('rel-cousin-3'), 'distant');
  assert.equal(relationGroupOfKey('rel-cousin-9'), 'distant');
  assert.equal(relationGroupOfKey('rel-ancestor-4'), 'distant');
  assert.equal(relationGroupOfKey('rel-descendant-7'), 'distant');
  assert.equal(relationGroupOfKey('rel-uncle-gen-3'), 'distant');
  assert.equal(relationGroupOfKey('rel-grandfather'), 'close');
  assert.equal(relationGroupOfKey('rel-father'), 'parents-children');
  assert.equal(relationGroupOfKey('rel-sister'), 'siblings');
});

test('единокровные и единоутробные ключи входят в группу «братья и сёстры» на сервере и у клиента', () => {
  const keys = [];
  for (const side of ['paternal', 'maternal']) for (const word of ['brother', 'sister', 'sibling']) keys.push(`rel-half-${word}-${side}`);
  assert.equal(keys.length, 6);
  for (const k of keys) {
    assert.equal(relationGroupOfKey(k), 'siblings', k);
    assert.equal(webGroupOfKey(k), 'siblings', k);
  }
  // Соседние неверные имена в «братьев» не попадают.
  for (const k of ['rel-half-brother', 'rel-half-uncle-paternal', 'rel-half-brother-paternal-x']) {
    assert.equal(relationGroupOfKey(k), webGroupOfKey(k), k);
    assert.notEqual(relationGroupOfKey(k), 'siblings', k);
  }
});

test('группа совпадения: свой человек — по дереву, чужой — только по оценке из ДНК', () => {
  assert.equal(matchGroupOf({ in_my_tree: true, relation_word_key: 'rel-son', relationship_key: 'dna-rel-parent-child' }), 'parents-children');
  assert.equal(matchGroupOf({ in_my_tree: false, relation_word_key: 'rel-son', relationship_key: 'dna-rel-distant' }), 'distant');
  assert.equal(matchGroupOf({ in_my_tree: false, relation_word_key: null, relationship_key: null }), 'other');
});

test('параметры страницы: без limit — всё, границы 1..100, остальное — 400', () => {
  assert.deepEqual(parseMatchesQuery({}).value, { paged: false, limit: null, offset: 0, q: '', sort: 'cm', group: 'all' });
  assert.deepEqual(parseMatchesQuery({ limit: '10', offset: '20', q: ' Ivan ', sort: 'name', group: 'siblings' }).value,
    { paged: true, limit: 10, offset: 20, q: 'Ivan', sort: 'name', group: 'siblings' });
  assert.equal(parseMatchesQuery({ limit: '1' }).value.limit, 1);
  assert.equal(parseMatchesQuery({ limit: String(MATCH_PAGE_MAX) }).value.limit, MATCH_PAGE_MAX);
  for (const bad of [{ limit: '0' }, { limit: '-1' }, { limit: '101' }, { limit: 'abc' }, { limit: '10.5' }, { limit: '' },
    { offset: '-1' }, { offset: 'x' }, { offset: '1.5' }, { offset: '1000001' }, { sort: 'drop' }, { group: 'nope' }, { q: 'x'.repeat(101) },
    { limit: ['1', '2'] }]) {
    assert.equal(parseMatchesQuery(bad).error, 'INVALID_INPUT', JSON.stringify(bad));
  }
  // offset без limit — это всё равно «без страниц»: смещение не применяется, но значение проверено
  assert.equal(parseMatchesQuery({ offset: '5' }).value.paged, false);
});

const item = (id, o = {}) => ({ id, matched_name: 'Имя' + id, shared_cm: 100, shared_segments: 5, created_at: '2026-01-01', in_my_tree: false, relationship_key: 'dna-rel-distant', ...o });

test('страницы: порядок по сМ и по id, total, счётчики групп и отсутствие дублей между страницами', () => {
  const items = [];
  for (let i = 1; i <= 25; i++) items.push(item('m' + String(i).padStart(2, '0'), { shared_cm: i % 5 === 0 ? 500 : 100 + i, relationship_key: i % 2 ? 'dna-rel-first-cousin' : 'dna-rel-distant' }));
  const seen = new Set();
  const cmOrder = [];
  for (let offset = 0; offset < 25; offset += 10) {
    const r = selectMatches(items, { paged: true, limit: 10, offset, q: '', sort: 'cm', group: 'all' });
    assert.equal(r.total, 25);
    assert.equal(r.page.length, offset === 20 ? 5 : 10);
    for (const m of r.page) { assert.ok(!seen.has(m.id)); seen.add(m.id); cmOrder.push(Number(m.shared_cm)); }
  }
  assert.equal(seen.size, 25);
  assert.deepEqual(cmOrder, [...cmOrder].sort((a, b) => b - a), 'порядок по сМ сохраняется через все страницы');
  const all = selectMatches(items, { paged: false, limit: null, offset: 0, q: '', sort: 'cm', group: 'all' });
  assert.equal(all.page.length, 25);
  const cm = all.page.map(m => Number(m.shared_cm));
  assert.deepEqual(cm, [...cm].sort((a, b) => b - a));
  assert.equal(Object.values(all.groups).reduce((a, b) => a + b, 0), 25);
  assert.equal(all.groups.cousin1, 13);
  assert.equal(all.groups.distant, 12);
});

test('равные сМ: позже созданные выше, затем id по убыванию — как в запросе; страницы не теряют и не дублируют строки', () => {
  const items = ['d', 'a', 'c', 'b'].map(id => item(id, { shared_cm: 50 }));
  const first = selectMatches(items, { paged: true, limit: 2, offset: 0, q: '', sort: 'cm', group: 'all' }).page.map(m => m.id);
  const second = selectMatches(items, { paged: true, limit: 2, offset: 2, q: '', sort: 'cm', group: 'all' }).page.map(m => m.id);
  assert.deepEqual([...first, ...second], ['d', 'c', 'b', 'a']);
  const dated = [item('x', { shared_cm: 50, created_at: '2026-01-01' }), item('y', { shared_cm: 50, created_at: new Date('2026-03-01') }), item('z', { shared_cm: 50, created_at: '2026-02-01' })];
  assert.deepEqual(selectMatches(dated, { paged: false, limit: null, offset: 0, q: '', sort: 'cm', group: 'all' }).page.map(m => m.id), ['y', 'z', 'x']);
  // драйвер БД отдаёт Date: миллисекунды в одну секунду не теряются
  const ms = [item('p', { shared_cm: 50, created_at: new Date('2026-01-01T00:00:00.100Z') }), item('q', { shared_cm: 50, created_at: new Date('2026-01-01T00:00:00.900Z') })];
  assert.deepEqual(selectMatches(ms, { paged: false, limit: null, offset: 0, q: '', sort: 'cm', group: 'all' }).page.map(m => m.id), ['q', 'p']);
});

test('поиск и сортировка по имени идут по уже подставленному имени, а не по настоящему', () => {
  const items = [item('1', { matched_name: '<Private> Martens', real_name_hidden: 'Ivan Martens' }), item('2', { matched_name: 'Anna Krieger' })];
  const byReal = selectMatches(items, { paged: false, limit: null, offset: 0, q: 'ivan', sort: 'cm', group: 'all' });
  assert.equal(byReal.total, 0);
  const byShown = selectMatches(items, { paged: false, limit: null, offset: 0, q: 'private', sort: 'cm', group: 'all' });
  assert.equal(byShown.total, 1);
  const sorted = selectMatches(items, { paged: false, limit: null, offset: 0, q: '', sort: 'name', group: 'all' });
  // порядок задаёт подставленное имя: «<Private> Martens» идёт до «Anna Krieger», как знак перед буквой
  assert.deepEqual(sorted.page.map(m => m.id), ['1', '2']);
});

test('фильтр группы меняет total, но не счётчики групп; поиск и смещение за пределами не ломают ответ', () => {
  const items = [item('1', { relationship_key: 'dna-rel-sibling' }), item('2', { relationship_key: 'dna-rel-distant' }), item('3', { relationship_key: 'dna-rel-distant' })];
  const r = selectMatches(items, { paged: true, limit: 10, offset: 0, q: '', sort: 'cm', group: 'distant' });
  assert.equal(r.total, 2);
  assert.equal(r.groups.siblings, 1);
  assert.equal(r.groups.distant, 2);
  const beyond = selectMatches(items, { paged: true, limit: 10, offset: 100, q: '', sort: 'cm', group: 'all' });
  assert.equal(beyond.page.length, 0);
  assert.equal(beyond.total, 3);
  assert.equal(selectMatches([], { paged: true, limit: 10, offset: 0, q: '', sort: 'cm', group: 'all' }).total, 0);
});

test('пустые значения сМ и сегментов уходят в конец и не ломают сортировку', () => {
  const items = [item('1', { shared_cm: null }), item('2', { shared_cm: 10 }), item('3', { shared_cm: undefined }), item('4', { shared_cm: '7.5' })];
  const r = selectMatches(items, { paged: false, limit: null, offset: 0, q: '', sort: 'cm', group: 'all' });
  // пустые значения в конце; между собой — по прежнему правилу ничьей (id по убыванию)
  assert.deepEqual(r.page.map(m => m.id), ['2', '4', '3', '1']);
  const s = selectMatches(items.map((m, i) => ({ ...m, shared_segments: i === 1 ? 9 : null })), { paged: false, limit: null, offset: 0, q: '', sort: 'segments', group: 'all' });
  assert.equal(s.page[0].id, '2');
});
