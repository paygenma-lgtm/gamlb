import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:1/test';
const { getDb } = await import('../src/db.js');
const { default: router } = await import('../src/dna.js');

const TREE = '10000000-0000-4000-8000-000000000001', PROFILE = '20000000-0000-4000-8000-000000000001';
const FOREIGN_TREE = '10000000-0000-4000-8000-000000000002';
const pid = n => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = pid(1), SON = pid(2), FATHER = pid(3);
const RELS = [
  { relation_type: 'parent', from_person_id: ME, to_person_id: SON },
  { relation_type: 'parent', from_person_id: FATHER, to_person_id: ME }
];
const SEX = { [ME]: 'male', [SON]: 'male', [FATHER]: 'male' };

// Совпадения: свой сын, свой отец, потом «чужие» с разной степенью родства, часть из них — живые люди с настоящим именем в записи.
function fixtureRows(foreignCount) {
  const rows = [
    { id: 'm-son', matched_name: 'Son Martens', shared_cm: 3535, shared_segments: 39, largest_segment_cm: 212, is_auto: true, relationship_key: 'dna-rel-parent-child', matched_tree_id: TREE, matched_person_id: SON, matched_living_status: 'living', own_disclosure: false, mp_disclosure: false, viewed_at: null, created_at: '2026-01-01' },
    { id: 'm-father', matched_name: 'Father Martens', shared_cm: 3480, shared_segments: 41, largest_segment_cm: 205, is_auto: true, relationship_key: 'dna-rel-parent-child', matched_tree_id: TREE, matched_person_id: FATHER, matched_living_status: 'deceased', own_disclosure: false, mp_disclosure: false, viewed_at: null, created_at: '2026-01-01' }
  ];
  for (let i = 0; i < foreignCount; i++) {
    rows.push({
      id: 'f' + String(i).padStart(3, '0'), matched_name: i % 3 === 0 ? 'Ivan Hidden' : 'Visible Person ' + i, shared_cm: 800 - i, shared_segments: 20, largest_segment_cm: 60, is_auto: true,
      relationship_key: i % 2 ? 'dna-rel-first-cousin' : 'dna-rel-distant', matched_tree_id: FOREIGN_TREE, matched_person_id: pid(100 + i), matched_surname: 'Hidden', matched_avatar_id: 'secret-avatar-' + i,
      matched_living_status: i % 3 === 0 ? 'living' : 'deceased', matched_privacy_status: 'public', matched_owner_name: 'Secret Owner', matched_tree_name: 'Secret Tree',
      own_disclosure: i % 4 === 0, mp_disclosure: i % 4 === 0, viewed_at: null, created_at: '2026-01-01'
    });
  }
  return rows;
}

async function serve(t, foreignCount, extraRows = []) {
  let queries = 0;
  const rows = [...fixtureRows(foreignCount), ...extraRows];
  t.mock.method(getDb(), 'query', async (sql, values) => {
    queries++;
    if (sql.startsWith('select * from trees')) return { rows: [{ id: TREE }] };
    if (sql.startsWith('select id from dna_profiles')) return { rows: [{ id: PROFILE }] };
    if (sql.startsWith('select person_id from dna_profiles')) return { rows: [{ person_id: ME }] };
    if (sql.includes('from dna_matches m')) return { rows };
    if (sql.includes('from relationships')) return { rows: RELS };
    if (sql.includes('from persons where id = any')) return { rows: Object.entries(SEX).map(([id, sex]) => ({ id, sex })) };
    // treePublic.describePersonsForMatch — поля человека с другой стороны совпадения,
    // прежде бравшиеся тем же большим JOIN, что и dna_matches (fixtureRows их задаёт
    // по matched_person_id, как раньше задавал бы JOIN persons/person_names/events).
    if (sql.includes('from persons p') && sql.includes('left join person_names')) {
      const ids = new Set(values[0] || []);
      const byPersonId = new Map(rows.filter(r => r.matched_person_id).map(r => [r.matched_person_id, r]));
      return {
        rows: [...ids].filter(id => byPersonId.has(id)).map(id => {
          const r = byPersonId.get(id);
          return {
            id,
            given_name: r.matched_given_name ?? null,
            surname: r.matched_surname ?? null,
            birth_date: r.matched_birth_date ?? null,
            death_date: r.matched_death_date ?? null,
            avatar_document_id: r.matched_avatar_id ?? null,
            living_status: r.matched_living_status ?? null,
            privacy_status: r.matched_privacy_status ?? null
          };
        })
      };
    }
    // treePublic.listSurnamesInTrees — используется и для своего дерева (TREE),
    // и для чужих (FOREIGN_TREE) одной и той же формой запроса; вызывающий код
    // сам выбирает нужный tree_id из результата, лишние строки не мешают.
    if (sql.includes('from person_names n') && sql.includes('join persons p')) {
      return { rows: [
        { tree_id: TREE, surname: 'martens' }, { tree_id: TREE, surname: 'krieger' },
        { tree_id: FOREIGN_TREE, surname: 'martens' }, { tree_id: FOREIGN_TREE, surname: 'other' }
      ] };
    }
    throw new Error('Unexpected query: ' + sql.slice(0, 80));
  });
  const app = express();
  app.use((req, res, next) => { req.user = { id: 'owner' }; next(); });
  app.use(router);
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async (qs = '') => { const r = await fetch(`${base}/trees/${TREE}/dna/profiles/${PROFILE}/matches${qs}`); return { status: r.status, body: await r.json() }; };
  return { get, queries: () => queries };
}

test('без параметров ответ целиком, как раньше, плюс total и счётчики групп', async t => {
  const s = await serve(t, 28);
  const r = await s.get();
  assert.equal(r.status, 200);
  assert.equal(r.body.matches.length, 30);
  assert.equal(r.body.total, 30);
  assert.equal(r.body.limit, null);
  assert.equal(Object.values(r.body.groups).reduce((a, b) => a + b, 0), 30);
  assert.equal(r.body.groups['parents-children'], 2);
});

test('родство по дереву считается от человека набора: сын и отец названы словами', async t => {
  const s = await serve(t, 3);
  const { body } = await s.get();
  const byId = Object.fromEntries(body.matches.map(m => [m.id, m]));
  assert.equal(byId['m-son'].relation_word_key, 'rel-son');
  assert.equal(byId['m-father'].relation_word_key, 'rel-father');
  assert.equal(byId['m-son'].in_my_tree, true);
  assert.equal(byId['f000'].relation_word_key, null);
});

test('страницы: десять за раз, без дублей между страницами, total и порядок по сМ', async t => {
  const s = await serve(t, 28);
  const seen = new Set();
  let total = 0;
  for (const offset of [0, 10, 20]) {
    const r = await s.get(`?limit=10&offset=${offset}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 30);
    assert.equal(r.body.limit, 10);
    assert.equal(r.body.offset, offset);
    for (const m of r.body.matches) { assert.ok(!seen.has(m.id)); seen.add(m.id); total++; }
  }
  assert.equal(total, 30);
  const first = await s.get('?limit=10&offset=0');
  assert.deepEqual(first.body.matches.slice(0, 2).map(m => m.id), ['m-son', 'm-father']);
});

test('число запросов к базе не зависит от числа совпадений', async t => {
  const small = await serve(t, 3);
  await small.get('?limit=10');
  const smallQueries = small.queries();
  const big = await serve(t, 200);
  await big.get('?limit=10');
  assert.equal(big.queries(), smallQueries);
  // Было 9: ADR-DEP-001 (treePublic.describePersonsForMatch) добавил один
  // пакетный запрос вместо прежнего большого JOIN с persons/person_names/events —
  // число запросов всё ещё не растёт с числом совпадений (проверено выше).
  assert.ok(big.queries() <= 10, 'запросов: ' + big.queries());
});

test('неверные параметры — 400, а не молчаливое исправление', async t => {
  const s = await serve(t, 5);
  for (const qs of ['?limit=0', '?limit=101', '?limit=abc', '?offset=-1', '?sort=drop', '?group=nope', '?limit=10&offset=1.5']) {
    const r = await s.get(qs);
    assert.equal(r.status, 400, qs);
    assert.equal(r.body.error, 'INVALID_INPUT', qs);
  }
});

test('приватность: настоящее имя живого чужого человека не отдаётся и не ищется', async t => {
  const s = await serve(t, 12);
  const all = await s.get();
  assert.ok(!JSON.stringify(all.body).includes('Ivan Hidden'), 'настоящее имя в ответе');
  const found = await s.get('?q=ivan');
  assert.equal(found.body.total, 0);
  assert.equal(found.body.matches.length, 0);
  const shown = all.body.matches.find(m => m.id === 'f000');
  assert.equal(shown.matched_given_name, null);
  assert.equal(shown.age_range, null);
});

test('приватность: владелец и дерево чужого — только при раскрытии у обеих сторон, общие фамилии — только им', async t => {
  const s = await serve(t, 8);
  const { body } = await s.get();
  const f0 = body.matches.find(m => m.id === 'f000');   // раскрытие у обеих сторон
  const f1 = body.matches.find(m => m.id === 'f001');   // раскрытия нет
  assert.equal(f0.matched_owner_name, 'Secret Owner');
  assert.deepEqual(f0.shared_surnames, ['martens']);
  assert.equal(f1.matched_owner_name, null);
  assert.equal(f1.matched_tree_name, null);
  assert.equal(f1.matched_person_id, null);
  assert.deepEqual(f1.shared_surnames, []);
  for (const m of body.matches) {
    assert.ok(!('own_disclosure' in m) && !('mp_disclosure' in m) && !('matched_living_status' in m) && !('genotype_path' in m) && !('matched_avatar_id' in m));
    assert.ok(!JSON.stringify(m).includes('secret-avatar'));
  }
});

test('варианты родства по сМ: у чужих до трёх вариантов с суммой 100 %, у людей своего дерева их нет', async t => {
  const s = await serve(t, 6);
  const { body } = await s.get('?limit=50');
  const byId = Object.fromEntries(body.matches.map(m => [m.id, m]));
  assert.equal(byId['m-son'].dna_candidates, null);
  assert.equal(byId['m-father'].dna_candidates, null);
  for (const m of body.matches.filter(x => x.id.startsWith('f'))) {
    const c = m.dna_candidates;
    assert.ok(c && c.items.length >= 1 && c.items.length <= 3, m.id);
    assert.equal(c.items.reduce((sum, i) => sum + i.percent, 0) + c.other_percent, 100, m.id);
    for (const i of c.items) { assert.ok(i.word_keys.length >= 1 && i.word_keys.every(k => k.startsWith('rel-'))); assert.equal(typeof i.half, 'boolean'); }
  }
  // без limit тоже
  const all = await s.get();
  assert.ok(all.body.matches.find(m => m.id === 'f001').dna_candidates);
});

test('варианты родства: у ручной записи (не автоматической) их нет, у автоматической с теми же сМ есть', async t => {
  const common = { matched_name: 'Руками', shared_cm: 500, shared_segments: 9, largest_segment_cm: 40, relationship_key: 'dna-rel-distant', matched_tree_id: null, matched_person_id: null, own_disclosure: false, mp_disclosure: false, viewed_at: null, created_at: '2026-01-01' };
  const s = await serve(t, 1, [{ ...common, id: 'z-manual', is_auto: false }, { ...common, id: 'z-auto', matched_name: 'Авто', is_auto: true }]);
  const { body } = await s.get();
  assert.equal(body.matches.find(m => m.id === 'z-manual').dna_candidates, null);
  assert.ok(body.matches.find(m => m.id === 'z-auto').dna_candidates);
});

test('фильтр группы и поиск уменьшают total, счётчики групп остаются по всем совпадениям', async t => {
  const s = await serve(t, 20);
  const all = await s.get('?limit=10');
  const distant = await s.get('?limit=10&group=distant');
  assert.ok(distant.body.total < all.body.total);
  assert.deepEqual(distant.body.groups, all.body.groups);
  for (const m of distant.body.matches) assert.equal(m.relationship_key, 'dna-rel-distant');
  const named = await s.get('?q=father');
  assert.equal(named.body.total, 1);
  assert.equal(named.body.matches[0].id, 'm-father');
});
