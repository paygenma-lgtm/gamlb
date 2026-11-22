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

const HALF_KEYS = [];
for (const side of ['paternal', 'maternal']) for (const word of ['brother', 'sister', 'sibling']) HALF_KEYS.push(`rel-half-${word}-${side}`);

test('единокровные и единоутробные: слово с признаком половинности совпадает с сервером на всех путях и полах', () => {
  const halves = [null, 'paternal', 'maternal'];
  let checked = 0;
  for (const kinds of sequences(4)) {
    const n = kinds.length;
    for (const second of SEXES) for (const last of SEXES) for (const half of halves) {
      const sexes = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 'male' : i === 1 ? second : i === n ? last : 'female'));
      if (n === 1) sexes[1] = last;
      assert.equal(tree.relationKeyFromPath(kinds, sexes, half), api.relationKeyFromPath(kinds, sexes, half), `${kinds.join('>')} ${sexes.join(',')} ${half}`);
      checked++;
    }
  }
  assert.ok(checked > 1000, 'проверено: ' + checked);
  const emitted = new Set();
  for (const half of halves) for (const last of ['male', 'female', null]) emitted.add(api.relationKeyFromPath(['up', 'down'], ['male', 'male', last], half));
  for (const key of HALF_KEYS) assert.ok(emitted.has(key), 'сервер не выдаёт ' + key);
});

test('единокровные и единоутробные: сторона (halfSiblingSide) совпадает у сервера и экрана на случайных деревьях', () => {
  let half = 0, total = 0;
  for (const seed of [3, 11, 99, 2026]) {
    const rnd = mulberry(seed);
    const count = 40;
    const ids = Array.from({ length: count }, (_, i) => `p${String(i).padStart(3, '0')}`);
    const rels = [];
    let tick = 0;
    const add = (a, b) => rels.push({ id: `r${String(++tick).padStart(4, '0')}`, treeId: 't', type: 'parent', fromPersonId: a, toPersonId: b, createdAt: `2026-01-01T00:00:${String(tick % 60).padStart(2, '0')}Z` });
    for (let i = 1; i < count; i++) {
      add(ids[Math.floor(rnd() * i)], ids[i]);
      if (rnd() < 0.6) add(ids[Math.floor(rnd() * i)], ids[i]);
      if (rnd() < 0.1) add(ids[Math.floor(rnd() * i)], ids[i]);
    }
    const apiMap = api.parentsByChildMap(rels.map((r) => ({ relation_type: r.type, from_person_id: r.fromPersonId, to_person_id: r.toPersonId })));
    const treeMap = tree.parentsByChild(rels);
    const sexOf = (id) => (Number(id.slice(1)) % 3 === 0 ? null : Number(id.slice(1)) % 3 === 1 ? 'male' : 'female');
    for (const a of ids) for (const b of ids) {
      if (a === b) continue;
      for (const shared of treeMap.get(a) ?? []) {
        const s = api.halfSiblingSide(apiMap, a, b, shared, sexOf(shared));
        assert.equal(tree.halfSiblingSide(treeMap, a, b, shared, sexOf(shared)), s, `${seed} ${a} ${b} ${shared}`);
        total++;
        if (s) half++;
      }
    }
  }
  assert.ok(total > 500 && half > 10, `пар: ${total}, половинных: ${half}`);
});

test('единокровные и единоутробные: слова на трёх языках в таблице экрана совпадают со словами кабинета', () => {
  const expected = {
    ru: ['Единокровный брат', 'Единокровная сестра', 'Единокровный брат или сестра', 'Единоутробный брат', 'Единоутробная сестра', 'Единоутробный брат или сестра'],
    de: ['Halbbruder', 'Halbschwester', 'Halbgeschwister', 'Halbbruder', 'Halbschwester', 'Halbgeschwister'],
    en: ['Half-brother', 'Half-sister', 'Half-sibling', 'Half-brother', 'Half-sister', 'Half-sibling']
  };
  const order = ['rel-half-brother-paternal', 'rel-half-sister-paternal', 'rel-half-sibling-paternal', 'rel-half-brother-maternal', 'rel-half-sister-maternal', 'rel-half-sibling-maternal'];
  assert.deepEqual([...HALF_KEYS].sort(), [...order].sort());
  for (const lang of ['ru', 'de', 'en']) {
    const table = treeWords.relationWordTable(lang);
    const web = relationWordEntries(lang);
    order.forEach((key, i) => {
      assert.equal(table[key], expected[lang][i], `${key} (${lang}) экран`);
      assert.equal(web[key], expected[lang][i], `${key} (${lang}) кабинет`);
    });
  }
});

test('единокровные и единоутробные: analyzeRelation и сервер дают одно слово по одним связям', () => {
  const sexes = { F: 'male', M: 'female', N: 'female', O: 'male', X: 'male', Y: 'female', Z: 'male' };
  const people = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  let tick = 0;
  const rel = (p, c) => ({ id: `r${String(++tick).padStart(3, '0')}`, treeId: 't', type: 'parent', fromPersonId: p, toPersonId: c, createdAt: `2026-01-01T00:00:${String(tick).padStart(2, '0')}Z` });
  const rels = [rel('F', 'X'), rel('M', 'X'), rel('F', 'Y'), rel('N', 'Y'), rel('M', 'Z'), rel('O', 'Z')];
  const apiRows = rels.map((r) => ({ relation_type: r.type, from_person_id: r.fromPersonId, to_person_id: r.toPersonId }));
  const apiEdges = api.buildRelationEdges(apiRows);
  const byChild = api.parentsByChildMap(apiRows);
  const edges = tree.buildRelationEdges(rels);
  for (const [from, to] of [['X', 'Y'], ['Y', 'X'], ['X', 'Z'], ['Z', 'X'], ['Y', 'Z']]) {
    const found = tree.analyzeRelation(people, rels, tree.relationReach(edges, from), from, to);
    const path = api.relationPathTo(api.relationReach(apiEdges, from), to);
    const nodeSexes = path.nodes.map((id) => sexes[id]);
    const side = path.kinds.join('>') === 'up>down' ? api.halfSiblingSide(byChild, path.nodes[0], path.nodes[2], path.nodes[1], nodeSexes[1]) : null;
    assert.equal(found.key, api.relationKeyFromPath(path.kinds, nodeSexes, side), `${from}→${to}`);
  }
  assert.equal(tree.analyzeRelation(people, rels, tree.relationReach(edges, 'X'), 'X', 'Y').key, 'rel-half-sister-paternal');
  assert.equal(tree.analyzeRelation(people, rels, tree.relationReach(edges, 'X'), 'X', 'Z').key, 'rel-half-brother-maternal');
});

// ── Родители «как на дереве»: сервер, экран и холст читают одно правило (решение владельца 03.10, №12) ──────────

const graphModule = await (async () => {
  const { default: ts } = await import('typescript');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'gamlb-parents-'));
  for (const name of ['types', 'buildTreeGraph']) {
    const source = fs.readFileSync(new URL(`../../web-tree/src/entities/family-graph/model/${name}.ts`, import.meta.url), 'utf8');
    const js = ts
      .transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
      .outputText.replace(/from '\.\/types'/g, "from './types.js'");
    writeFileSync(join(dir, `${name}.js`), js);
  }
  return import(`file://${join(dir, 'buildTreeGraph.js')}`);
})();
const treeParents = await import('../../web-tree/src/features/relationships/model/treeParents.ts');

function treeScenario(peopleSpec, linkSpec) {
  const people = peopleSpec.map(([id, birthDate]) => ({ id, treeId: 't', givenName: id, surname: '', fullName: id, sex: 'unknown', livingStatus: 'unknown', privacyStatus: 'private', avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-01-01', ...(birthDate ? { birthDate } : {}) }));
  const links = linkSpec.map(([type, from, to, marriageDate], i) => ({ id: `l${String(i).padStart(2, '0')}`, treeId: 't', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01', ...(marriageDate ? { marriageDate } : {}) }));
  const rows = links.map((l) => ({ id: l.id, tree_id: 't', relation_type: l.type, from_person_id: l.fromPersonId, to_person_id: l.toPersonId, marriage_date: l.marriageDate ?? null }));
  const birthYears = new Map(people.map((p) => [p.id, p.birthDate ? Number(p.birthDate.match(/\d{4}/g).pop()) : null]));
  const graph = graphModule.buildTreeGraph(people, links);
  const screen = treeParents.withTreeParents(links, graph.unions.values(), 't').filter((l) => l.id.startsWith('tree-parent:')).map((l) => `${l.fromPersonId}>${l.toPersonId}`).sort();
  const server = api.inferSecondParents(rows, (id) => birthYears.get(id) ?? null).map((r) => `${r.from_person_id}>${r.to_person_id}`).sort();
  return { screen, server, needBirth: api.childrenNeedingBirthYear(rows) };
}

test('второй родитель: один брак — супруг становится родителем, сервер и экран дают те же связи, что граф дерева', () => {
  const r = treeScenario([['F'], ['M'], ['X'], ['Y']], [['spouse', 'F', 'M'], ['parent', 'F', 'X'], ['parent', 'F', 'Y']]);
  assert.deepEqual(r.screen, ['M>X', 'M>Y']);
  assert.deepEqual(r.server, r.screen);
});

test('второй родитель: два брака — по дате брака и рождения; без дат не угадываем; сервер, экран и граф совпадают', () => {
  const people = [['man'], ['w1'], ['w2'], ['a', '1950'], ['b', '12.05.1965'], ['c']];
  const links = [['spouse', 'man', 'w1', '1948'], ['spouse', 'man', 'w2', '03.03.1960'], ['parent', 'man', 'a'], ['parent', 'man', 'b'], ['parent', 'man', 'c']];
  const r = treeScenario(people, links);
  assert.deepEqual(r.screen, ['w1>a', 'w2>b'], '1950 — первый брак, 1965 — второй, без даты рождения — не угадываем');
  assert.deepEqual(r.server, r.screen);
  assert.deepEqual([...r.needBirth].sort(), ['a', 'b', 'c'], 'год рождения нужен там, где браков несколько и у всех есть год');
  const noDates = treeScenario([['man'], ['w1'], ['w2'], ['a', '1950']], [['spouse', 'man', 'w1'], ['spouse', 'man', 'w2'], ['parent', 'man', 'a']]);
  assert.deepEqual(noDates.screen, []);
  assert.deepEqual(noDates.server, []);
  assert.deepEqual(noDates.needBirth, [], 'браки без годов: год рождения не нужен, запрос не делается');
});

test('второй родитель: оба родителя записаны или супруга нет — ничего не достраивается', () => {
  const both = treeScenario([['F'], ['M'], ['X']], [['spouse', 'F', 'M'], ['parent', 'F', 'X'], ['parent', 'M', 'X']]);
  assert.deepEqual(both.screen, []);
  assert.deepEqual(both.server, []);
  const alone = treeScenario([['F'], ['X']], [['parent', 'F', 'X']]);
  assert.deepEqual(alone.screen, []);
  assert.deepEqual(alone.server, []);
});

test('второй родитель: мать одним шагом, а братья делят обоих родителей, на сервере и на экране одно слово', () => {
  const sexes = { F: 'male', M: 'female', X: 'male', Y: 'male' };
  const people = new Map(Object.entries(sexes).map(([id, sex]) => [id, { id, sex }]));
  const links = [['spouse', 'F', 'M'], ['parent', 'F', 'X'], ['parent', 'F', 'Y']].map(([type, a, b], i) => ({ id: `l${i}`, treeId: 't', type, fromPersonId: a, toPersonId: b, createdAt: `2026-01-01T00:00:0${i}Z` }));
  const graph = graphModule.buildTreeGraph([...Object.keys(sexes)].map((id) => ({ id, treeId: 't', avatar: {} })), links);
  const merged = treeParents.withTreeParents(links, graph.unions.values(), 't');
  const found = tree.analyzeRelation(people, merged, tree.relationReach(tree.buildRelationEdges(merged), 'X'), 'X', 'M');
  assert.equal(found.key, 'rel-mother');
  assert.deepEqual(found.kinds, ['up'], 'мать — один шаг вверх');
  const rows = links.map((l) => ({ id: l.id, tree_id: 't', relation_type: l.type, from_person_id: l.fromPersonId, to_person_id: l.toPersonId, marriage_date: null }));
  const all = [...rows, ...api.inferSecondParents(rows)];
  const path = api.relationPathTo(api.relationReach(api.buildRelationEdges(all), 'X'), 'M');
  assert.equal(api.relationKeyFromPath(path.kinds, path.nodes.map((id) => sexes[id])), found.key);
  const brothers = tree.analyzeRelation(people, merged, tree.relationReach(tree.buildRelationEdges(merged), 'X'), 'X', 'Y');
  assert.equal(brothers.key, 'rel-brother', 'родители оба общие — не единокровный');
});
