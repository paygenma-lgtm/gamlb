import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Экран «Отношения» считает родство в браузере (apps/web-tree). Здесь он сверяется с сервером: слова родства,
// обход графа и подписи должны совпадать с теми, что даёт сервер в карточке ДНК и в «Кто кому кем приходится».
// Пул базы не подключается: запросы не выполняются.
process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:1/test';
const api = await import('../src/treeTools.js');
const tree = await import('../../web-tree/src/features/relationships/model/relationPath.ts');
const treeWords = await import('../../web-tree/src/features/relationships/model/relationWords.ts');
const { relationWordEntries } = await import('../../web/src/relationWords.js');

const SEXES = ['male', 'female', null, 'x'];
const KINDS = ['up', 'down', 'spouse'];

function* sequences(maxLength) {
  let level = [[]];
  for (let length = 1; length <= maxLength; length++) {
    const next = [];
    for (const prefix of level) for (const kind of KINDS) next.push([...prefix, kind]);
    yield* next;
    level = next;
  }
}

test('слова родства: все пути до шести шагов и все значимые комбинации полов совпадают с сервером', () => {
  let checked = 0;
  assert.equal(tree.relationKeyFromPath([], ['male']), api.relationKeyFromPath([], ['male']));
  for (const kinds of sequences(6)) {
    const n = kinds.length;
    // Полы значимы только у второго и последнего узла; остальные заполняются «обычным» значением.
    for (const second of SEXES) {
      for (const last of SEXES) {
        const sexes = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 'male' : i === 1 ? second : i === n ? last : 'female'));
        if (n === 1) sexes[1] = last;
        assert.equal(tree.relationKeyFromPath(kinds, sexes), api.relationKeyFromPath(kinds, sexes), `${kinds.join('>')} ${sexes.join(',')}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 17000, 'проверено сочетаний: ' + checked);
});

test('слова родства: кровные пути до двенадцати колен (граница десяти) и неупорядоченные пути', () => {
  let checked = 0;
  for (let up = 0; up <= 12; up++) {
    for (let down = 0; down <= 12; down++) {
      if (!up && !down) continue;
      const kinds = [...Array(up).fill('up'), ...Array(down).fill('down')];
      for (const last of ['male', 'female', null]) {
        const sexes = Array(kinds.length + 1).fill('female');
        sexes[kinds.length] = last;
        assert.equal(tree.relationKeyFromPath(kinds, sexes), api.relationKeyFromPath(kinds, sexes), `up ${up} down ${down} ${last}`);
        checked++;
      }
    }
  }
  for (let a = 1; a <= 12; a++) {
    const kinds = [...Array(a).fill('down'), ...Array(a).fill('up')];
    const sexes = Array(kinds.length + 1).fill('male');
    assert.equal(tree.relationKeyFromPath(kinds, sexes), api.relationKeyFromPath(kinds, sexes));
    checked++;
  }
  assert.ok(checked > 500);
  assert.equal(tree.RELATION_MAX_GENERATIONS, api.RELATION_MAX_GENERATIONS);
});

// Случайное дерево с фиксированным seed: по связи на каждую вставку, время и id возрастают вместе, как порядок сервера.
function mulberry(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

test('обход графа и выбранный путь совпадают с сервером на случайных деревьях (при равных путях — по порядку связей)', () => {
  for (const seed of [1, 7, 42, 2026]) {
    const rnd = mulberry(seed);
    const count = 60;
    const ids = Array.from({ length: count }, (_, i) => `p${String(i).padStart(3, '0')}`);
    const rels = [];
    let tick = 0;
    const add = (type, a, b) => rels.push({ id: `r${String(++tick).padStart(4, '0')}`, treeId: 't', type, fromPersonId: a, toPersonId: b, createdAt: `2026-01-01T00:${String(Math.floor(tick / 60)).padStart(2, '0')}:${String(tick % 60).padStart(2, '0')}Z` });
    for (let i = 1; i < count; i++) {
      add('parent', ids[Math.floor(rnd() * i)], ids[i]);
      if (rnd() < 0.5) add('parent', ids[Math.floor(rnd() * i)], ids[i]);
      if (rnd() < 0.3) add('spouse', ids[i], ids[Math.floor(rnd() * i)]);
      if (rnd() < 0.1) add('sibling', ids[i], ids[Math.floor(rnd() * i)]);
    }
    const apiRows = rels.map((r) => ({ relation_type: r.type, from_person_id: r.fromPersonId, to_person_id: r.toPersonId }));
    const apiEdges = api.buildRelationEdges(apiRows);
    const treeEdges = tree.buildRelationEdges(rels);
    for (const from of ids.filter((_, i) => i % 7 === 0)) {
      const apiReach = api.relationReach(apiEdges, from);
      const treeReach = tree.relationReach(treeEdges, from);
      assert.equal(treeReach.size, apiReach.size, `seed ${seed} from ${from}`);
      for (const to of ids) {
        const a = api.relationPathTo(apiReach, to);
        const b = tree.relationPathTo(treeReach, to);
        assert.deepEqual(b, a, `seed ${seed} ${from}→${to}`);
      }
    }
  }
});

test('слова на экране «Отношения»: каждый ключ сервера есть на трёх языках, значения равны словам кабинета', () => {
  const jsx = fs.readFileSync(new URL('../../web/src/i18n.jsx', import.meta.url), 'utf8');
  const langs = ['de', 'en', 'ru'];
  const tables = Object.fromEntries(langs.map((l) => [l, treeWords.relationWordTable(l)]));
  const generated = Object.fromEntries(langs.map((l) => [l, relationWordEntries(l)]));
  const baseKeys = Object.keys(tables.de).filter((key) => !(key in generated.de));
  assert.ok(baseKeys.length >= 40, 'базовые слова: ' + baseKeys.length);
  for (const key of baseKeys) {
    const matches = [...jsx.matchAll(new RegExp(`'${key}':\\s*'((?:[^'\\\\]|\\\\.)*)'`, 'g'))].map((m) => m[1].replace(/\\'/g, "'"));
    assert.equal(matches.length, 3, `${key}: в i18n.jsx ожидалось по одному значению на язык`);
    langs.forEach((lang, i) => assert.equal(tables[lang][key], matches[i], `${key} (${lang})`));
  }
  for (const lang of langs) {
    for (const [key, value] of Object.entries(generated[lang])) assert.equal(tables[lang][key], value, `${key} (${lang})`);
    assert.deepEqual(Object.keys(tables[lang]).sort(), Object.keys(tables.de).sort(), 'набор ключей ' + lang);
  }
  // Всё, что может выдать сервер: во всех языках есть подпись.
  const emitted = new Set();
  for (const kinds of sequences(5)) for (const last of ['male', 'female', null]) {
    const sexes = Array(kinds.length + 1).fill('female');
    sexes[kinds.length] = last;
    sexes[1] = 'male';
    emitted.add(api.relationKeyFromPath(kinds, sexes));
  }
  for (let up = 0; up <= 10; up++) for (let down = 0; down <= 10; down++) {
    if (!up && !down) continue;
    for (const last of ['male', 'female', null]) {
      const kinds = [...Array(up).fill('up'), ...Array(down).fill('down')];
      const sexes = Array(kinds.length + 1).fill('female');
      sexes[kinds.length] = last;
      emitted.add(api.relationKeyFromPath(kinds, sexes));
    }
  }
  assert.ok(emitted.size > 100, 'разных ключей: ' + emitted.size);
  for (const key of emitted) for (const lang of langs) assert.ok(tables[lang][key], `${key}: нет слова (${lang})`);
});

test('связь sibling и порядок связей: сервер и экран не расходятся на одинаковом времени создания', () => {
  const same = '2026-01-01T00:00:00Z';
  const rels = [
    { id: 'b', treeId: 't', type: 'parent', fromPersonId: 'p2', toPersonId: 'kid', createdAt: same },
    { id: 'a', treeId: 't', type: 'parent', fromPersonId: 'p1', toPersonId: 'kid', createdAt: same },
    { id: 'c', treeId: 't', type: 'sibling', fromPersonId: 'kid', toPersonId: 'p9', createdAt: same }
  ];
  // Сервер читает связи «order by created_at, id»: порядок — a, b, c.
  const serverRows = [...rels].sort((x, y) => (x.id < y.id ? -1 : 1)).map((r) => ({ relation_type: r.type, from_person_id: r.fromPersonId, to_person_id: r.toPersonId }));
  const a = api.relationPathTo(api.relationReach(api.buildRelationEdges(serverRows), 'kid'), 'p1');
  const b = tree.relationPathTo(tree.relationReach(tree.buildRelationEdges(rels), 'kid'), 'p1');
  assert.deepEqual(b, a);
  assert.equal(tree.relationPathTo(tree.relationReach(tree.buildRelationEdges(rels), 'kid'), 'p9'), null);
});
