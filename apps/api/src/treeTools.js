// Инструменты по древу: проверка согласованности, степень родства,
// статистика и совпадения с деревьями других пользователей.
import { Router } from 'express';
import { getDb } from './db.js';
import { PRIVACY_PRIVATE } from './privacy.js';
import { heavy } from './heavyLimits.js';

const router = Router();
const treeId = req => req.params.treeId;

async function assertTree(userId, id) {
  const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, userId]);
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

// Даты в базе лежат в двух видах — ISO и с точками. Год нужен обоим.
function yearOf(value) {
  const str = String(value || '');
  let m = str.match(/(\d{4})-\d{2}-\d{2}/);
  if (m) return Number(m[1]);
  m = str.match(/\d{2}\.\d{2}\.(\d{4})/);
  if (m) return Number(m[1]);
  m = str.match(/\b(\d{4})\b/);
  return m ? Number(m[1]) : null;
}

async function loadPeople(id) {
  const { rows } = await getDb().query(
    `select p.id, p.sex, n.given_name, n.surname, n.patronymic,
            b.date_original as birth_date, d.date_original as death_date
     from persons p
     left join person_names n on n.person_id = p.id and n.is_primary = true
     left join events b on b.person_id = p.id and b.event_type = 'birth'
     left join events d on d.person_id = p.id and d.event_type = 'death'
     where p.tree_id = $1 and p.deleted_at is null`,
    [id]
  );
  return rows;
}

const fullName = p => [p.given_name, p.patronymic, p.surname].filter(Boolean).join(' ').trim();


// Слово родства по упорядоченному пути от `from` к `to` (чистая функция, без БД).
// kinds — шаги: 'up' к родителю, 'down' к ребёнку, 'spouse' к супругу; sexes — пол каждого узла
// пути ('male' | 'female' | иное), на единицу длиннее kinds: sexes[0] — `from`, последний — `to`.
// Путь через супруга описывается только перечисленными ниже шаблонами; «родитель через супруга»
// и «ребёнок через супруга» остаются кровными словами: дерево бывает заполнено не полностью
// (ребёнок привязан к одному из родителей). Остальные пути через супруга — «Родственник».
// Предел родства по общему предку: десять колен в каждую сторону; дальше — просто «Родственник».
// Четвёртый параметр `half` ('paternal' | 'maternal' | null) задаёт только путь «вверх, вниз» (брат или сестра):
// общий отец — единокровный брат или сестра, общая мать — единоутробный. На остальные пути он не действует.
// Признак вычисляет halfSiblingSide по связям «родитель»; без него слово прежнее («брат», «сестра»).
export const RELATION_MAX_GENERATIONS = 10;
export function relationKeyFromPath(kinds, sexes, half = null) {
  const steps = kinds.length;
  if (!steps) return null;
  const sexOf = i => (sexes[i] === 'male' || sexes[i] === 'female' ? sexes[i] : null);
  const toSex = sexOf(steps);
  const pick = (m, f, n) => (toSex === 'male' ? m : toSex === 'female' ? f : n);
  const up = kinds.filter(k => k === 'up').length;
  const down = kinds.filter(k => k === 'down').length;
  const shape = kinds.join('>');

  if (up + down === steps) {
    // Родство по общему предку: сначала все шаги вверх, затем все вниз. Иначе (например, вниз и вверх через
    // общего ребёнка) это не кровное родство по предку, и счётчики шагов дали бы ложное «брат или сестра».
    const ordered = kinds.every((k, i) => (i < up ? k === 'up' : k === 'down'));
    if (!ordered || up > RELATION_MAX_GENERATIONS || down > RELATION_MAX_GENERATIONS) return 'rel-relative';
    if (down === 0) {
      if (up === 1) return pick('rel-father', 'rel-mother', 'rel-parent');
      if (up === 2) return pick('rel-grandfather', 'rel-grandmother', 'rel-grandparent');
      if (up === 3) return pick('rel-great-grandfather', 'rel-great-grandmother', 'rel-great-grandparent');
      return 'rel-ancestor-' + up;
    }
    if (up === 0) {
      if (down === 1) return pick('rel-son', 'rel-daughter', 'rel-child');
      if (down === 2) return pick('rel-grandson', 'rel-granddaughter', 'rel-grandchild');
      if (down === 3) return pick('rel-great-grandson', 'rel-great-granddaughter', 'rel-great-grandchild');
      return 'rel-descendant-' + down;
    }
    const near = Math.min(up, down);
    const gap = Math.abs(up - down);
    if (near === 1) {
      // Линия братьев и сестёр общего предка: брат, дядя, двоюродный дед, племянник, внучатый племянник.
      if (gap === 0) {
        if (up === 1 && (half === 'paternal' || half === 'maternal')) {
          return pick('rel-half-brother-' + half, 'rel-half-sister-' + half, 'rel-half-sibling-' + half);
        }
        return pick('rel-brother', 'rel-sister', 'rel-sibling');
      }
      if (up > down) {
        if (gap === 1) return pick('rel-uncle', 'rel-aunt', 'rel-uncle-aunt');
        if (gap === 2) return pick('rel-great-uncle', 'rel-great-aunt', 'rel-great-uncle-aunt');
        return 'rel-uncle-gen-' + gap;
      }
      if (gap === 1) return pick('rel-nephew', 'rel-niece', 'rel-nephew-niece');
      if (gap === 2) return pick('rel-great-nephew', 'rel-great-niece', 'rel-great-nephew-niece');
      return 'rel-nephew-gen-' + gap;
    }
    // Двоюродные и дальше: степень n = меньшее число шагов минус один, k — на сколько поколений он старше или младше.
    const degree = near - 1;
    if (gap === 0) return degree === 1 ? 'rel-cousin' : degree === 2 ? 'rel-second-cousin' : 'rel-cousin-' + degree;
    if (degree === 1 && gap === 1) {
      return up > down
        ? pick('rel-cousin-uncle', 'rel-cousin-aunt', 'rel-cousin-uncle-aunt')
        : pick('rel-cousin-nephew', 'rel-cousin-niece', 'rel-cousin-nephew-niece');
    }
    return 'rel-cousin-' + degree + (up > down ? '-older-' : '-younger-') + gap;
  }

  if (shape === 'spouse') return pick('rel-husband', 'rel-wife', 'rel-spouse');
  if (shape === 'up>spouse') return pick('rel-father', 'rel-mother', 'rel-parent');
  if (shape === 'spouse>down') return pick('rel-son', 'rel-daughter', 'rel-child');
  // Супруг ребёнка: муж дочери — зять, жена сына — сноха.
  if (shape === 'down>spouse') return pick('rel-son-in-law', 'rel-daughter-in-law', 'rel-relative');
  // Родители супруга: пол супруга выбирает тесть/тёща или свёкор/свекровь.
  if (shape === 'spouse>up' || shape === 'spouse>up>down') {
    const spouseSex = sexOf(1);
    if (!spouseSex || !toSex) return 'rel-relative';
    const wife = spouseSex === 'female';
    if (shape === 'spouse>up') {
      return toSex === 'male' ? (wife ? 'rel-wifes-father' : 'rel-husbands-father') : (wife ? 'rel-wifes-mother' : 'rel-husbands-mother');
    }
    // Брат и сестра супруга: шурин, свояченица, деверь, золовка.
    return toSex === 'male' ? (wife ? 'rel-wifes-brother' : 'rel-husbands-brother') : (wife ? 'rel-wifes-sister' : 'rel-husbands-sister');
  }
  // Супруг брата или сестры: жена брата — невестка, муж сестры.
  if (shape === 'up>down>spouse') return pick('rel-sisters-husband', 'rel-brothers-wife', 'rel-relative');
  return 'rel-relative';
}

// Родители каждого ребёнка: Map(ребёнок → Set родителей). Повтор одинаковой связи множество не увеличивает.
export function parentsByChildMap(rels) {
  const map = new Map();
  for (const r of rels) {
    if (r.relation_type !== 'parent') continue;
    const set = map.get(r.to_person_id);
    if (set) set.add(r.from_person_id);
    else map.set(r.to_person_id, new Set([r.from_person_id]));
  }
  return map;
}

// Сторона половинного родства двоих детей общего родителя: 'paternal' (общий отец), 'maternal' (общая мать)
// или null. Слово ставится, только если общий родитель ровно один, у каждого из двоих записан ещё один
// родитель и известен пол общего родителя; иначе дерево неполное или родство полное — остаётся обычное слово.
// parentsOf — Map(ребёнок → набор или список родителей). Чистая функция, без базы.
export function halfSiblingSide(parentsOf, fromId, toId, sharedParentId, sharedParentSex) {
  const a = new Set(parentsOf.get(fromId) ?? []);
  const b = new Set(parentsOf.get(toId) ?? []);
  if (!a.has(sharedParentId) || !b.has(sharedParentId)) return null;
  let common = 0;
  for (const id of a) if (b.has(id)) common++;
  if (common !== 1 || a.size < 2 || b.size < 2) return null;
  return sharedParentSex === 'male' ? 'paternal' : sharedParentSex === 'female' ? 'maternal' : null;
}

// Признак половинности для найденного пути: только форма «вверх, вниз»; общий родитель — второй узел пути.
function halfSideOfPath(path, parentsOf, sexById) {
  if (path.kinds.length !== 2 || path.kinds[0] !== 'up' || path.kinds[1] !== 'down') return null;
  const shared = path.nodes[1];
  return halfSiblingSide(parentsOf, path.nodes[0], path.nodes[2], shared, sexById.get(shared) ?? null);
}

// Год из строки даты, как у графа дерева (apps/web-tree, buildTreeGraph): последняя группа из четырёх цифр,
// «BET 1960 AND 1962» даёт 1962.
function treeYear(value) {
  const years = String(value || '').match(/\d{4}/g);
  return years ? Number(years[years.length - 1]) : null;
}

// Дети с одним записанным родителем, у которого есть браки: ребёнок, родитель и его супруги с годом брака.
function singleParentCases(rels) {
  const parentsOf = new Map();
  const pairs = [];
  for (const r of rels) {
    if (r.from_person_id === r.to_person_id) continue;
    if (r.relation_type === 'parent') {
      if (!parentsOf.has(r.to_person_id)) parentsOf.set(r.to_person_id, new Set());
      parentsOf.get(r.to_person_id).add(r.from_person_id);
    } else if (r.relation_type === 'spouse') {
      pairs.push({ a: r.from_person_id, b: r.to_person_id, year: treeYear(r.marriage_date) });
    }
  }
  const cases = [];
  for (const [child, set] of parentsOf) {
    if (set.size !== 1) continue;
    const [parent] = set;
    const spouses = pairs
      .filter(p => p.a === parent || p.b === parent)
      .map(p => ({ id: p.a === parent ? p.b : p.a, year: p.year }));
    if (spouses.length) cases.push({ child, parent, spouses });
  }
  return cases;
}

// Дети, для которых выбор второго родителя зависит от года рождения: у родителя несколько браков, и у всех есть год.
export function childrenNeedingBirthYear(rels) {
  return singleParentCases(rels)
    .filter(c => c.spouses.length > 1 && c.spouses.every(s => s.year !== null))
    .map(c => c.child);
}

// Второй родитель по правилу дерева (решение владельца 03.10, №12; копия buildTreeGraph в apps/web-tree):
// у ребёнка один записанный родитель — вторым становится его супруг. Один брак — он; несколько — самый поздний
// брак не позже рождения ребёнка; без дат не угадываем. Возвращает только достроенные связи «родитель», в базу
// они не пишутся. birthYearOf(id) — год рождения ребёнка или null. Чистая функция, без базы.
export function inferSecondParents(rels, birthYearOf = () => null) {
  const derived = [];
  for (const c of singleParentCases(rels)) {
    let chosen;
    if (c.spouses.length === 1) {
      chosen = c.spouses[0].id;
    } else {
      const born = birthYearOf(c.child) ?? null;
      if (born !== null && c.spouses.every(s => s.year !== null)) {
        chosen = c.spouses.filter(s => s.year <= born).sort((x, y) => y.year - x.year)[0]?.id;
      }
    }
    if (chosen !== undefined && chosen !== c.child) {
      derived.push({
        id: `tree-parent:${chosen}>${c.child}`,
        tree_id: rels[0]?.tree_id,
        relation_type: 'parent',
        from_person_id: chosen,
        to_person_id: c.child
      });
    }
  }
  return derived.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

// Связи для расчёта родства: записанные плюс достроенные по правилу дерева. Год рождения запрашивается только
// у детей, где без него не выбрать (несколько браков с датами).
async function relsWithTreeParents(rels) {
  const need = childrenNeedingBirthYear(rels);
  const birth = new Map();
  if (need.length) {
    const { rows } = await getDb().query(
      "select person_id, date_original from events where person_id = any($1::uuid[]) and event_type = 'birth'",
      [need]
    );
    for (const row of rows) if (!birth.has(row.person_id)) birth.set(row.person_id, treeYear(row.date_original));
  }
  return [...rels, ...inferSecondParents(rels, id => birth.get(id) ?? null)];
}

// Граф связей дерева: «родитель» — шаги вверх и вниз, «супруг» — в обе стороны. Чистая функция, без базы.
export function buildRelationEdges(rels) {
  const edges = new Map();
  const addEdge = (a, b, kind) => {
    if (!edges.has(a)) edges.set(a, []);
    edges.get(a).push({ to: b, kind });
  };
  for (const r of rels) {
    if (r.relation_type === 'parent') {
      addEdge(r.to_person_id, r.from_person_id, 'up');
      addEdge(r.from_person_id, r.to_person_id, 'down');
    } else if (r.relation_type === 'spouse') {
      addEdge(r.from_person_id, r.to_person_id, 'spouse');
      addEdge(r.to_person_id, r.from_person_id, 'spouse');
    }
  }
  return edges;
}

// Поиск в ширину от одного человека до всех достижимых. Порядок обхода тот же, что у прежнего поиска «до одной цели»:
// кратчайший путь, при равных — по порядку связей. Очередь с индексом головы: shift() на массиве квадратичен.
export function relationReach(edges, fromPersonId) {
  const prev = new Map([[fromPersonId, null]]);
  const queue = [fromPersonId];
  for (let head = 0; head < queue.length; head++) {
    for (const e of edges.get(queue[head]) || []) {
      if (prev.has(e.to)) continue;
      prev.set(e.to, { from: queue[head], kind: e.kind });
      queue.push(e.to);
    }
  }
  return prev;
}

// Путь от fromPersonId к целевому человеку: шаги и узлы по порядку. null, если связи нет.
export function relationPathTo(prev, toPersonId) {
  if (!prev.has(toPersonId)) return null;
  const kinds = [], nodes = [toPersonId];
  for (let cur = toPersonId; prev.get(cur);) {
    const step = prev.get(cur);
    kinds.unshift(step.kind); nodes.unshift(step.from);
    cur = step.from;
  }
  return { kinds, nodes };
}

// Родство словами между двумя людьми одного древа. Используется и разделом
// «Кто кому кем приходится», и карточкой ДНК-совпадения.
// Возвращается ключ перевода: подпись зависит от языка и пола.
export async function relationKeyBetween(tid, fromPersonId, toPersonId) {
  if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) return null;
  const { rows: storedRels } = await getDb().query('select * from relationships where tree_id=$1 and deleted_at is null order by created_at, id', [tid]);
  const rels = await relsWithTreeParents(storedRels);
  const path = relationPathTo(relationReach(buildRelationEdges(rels), fromPersonId), toPersonId);
  if (!path) return null;
  // Пол всех людей пути одним запросом: число запросов на вызов не растёт.
  const { rows: sexRows } = await getDb().query('select id, sex from persons where id = any($1::uuid[])', [path.nodes]);
  const sexById = new Map(sexRows.map(r => [r.id, r.sex]));
  return relationKeyFromPath(path.kinds, path.nodes.map(id => sexById.get(id) ?? null), halfSideOfPath(path, parentsByChildMap(rels), sexById));
}

// Родство от одного человека ко многим: два запроса на всё дерево, а не два на каждого. Нужна списку ДНК-совпадений.
// Возвращает функцию keyFor(personId): ключ родства или null. Результат совпадает с relationKeyBetween.
export async function loadRelationKeys(tid, fromPersonId) {
  if (!fromPersonId) return () => null;
  const { rows: storedRels } = await getDb().query('select * from relationships where tree_id=$1 and deleted_at is null order by created_at, id', [tid]);
  const rels = await relsWithTreeParents(storedRels);
  const prev = relationReach(buildRelationEdges(rels), fromPersonId);
  if (prev.size < 2) return () => null;
  const { rows: sexRows } = await getDb().query('select id, sex from persons where id = any($1::uuid[])', [[...prev.keys()]]);
  const sexById = new Map(sexRows.map(r => [r.id, r.sex]));
  const parentsOf = parentsByChildMap(rels);
  const cache = new Map();
  return toPersonId => {
    if (!toPersonId || toPersonId === fromPersonId) return null;
    if (cache.has(toPersonId)) return cache.get(toPersonId);
    const path = relationPathTo(prev, toPersonId);
    const key = path ? relationKeyFromPath(path.kinds, path.nodes.map(id => sexById.get(id) ?? null), halfSideOfPath(path, parentsOf, sexById)) : null;
    cache.set(toPersonId, key);
    return key;
  };
}

// ==================== Проверка согласованности ====================
router.get('/trees/:treeId/consistency', ...heavy.consistency, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const people = await loadPeople(treeId(req));
    const byId = new Map(people.map(p => [p.id, p]));
    const { rows: rels } = await getDb().query(
      "select * from relationships where tree_id=$1 and deleted_at is null", [treeId(req)]
    );

    const issues = [];
    const currentYear = new Date().getFullYear();

    for (const p of people) {
      const b = yearOf(p.birth_date), d = yearOf(p.death_date);
      if (b && d && d < b) issues.push({ code: 'death-before-birth', personId: p.id, name: fullName(p), detail: b + ' → ' + d });
      if (b && b > currentYear) issues.push({ code: 'birth-in-future', personId: p.id, name: fullName(p), detail: String(b) });
      if (b && d && d - b > 115) issues.push({ code: 'too-old', personId: p.id, name: fullName(p), detail: (d - b) + '' });
      if (b && !d && currentYear - b > 115) issues.push({ code: 'no-death', personId: p.id, name: fullName(p), detail: (currentYear - b) + '' });
      if (!fullName(p)) issues.push({ code: 'no-name', personId: p.id, name: '—', detail: '' });
    }

    for (const r of rels.filter(r => r.relation_type === 'parent')) {
      const parent = byId.get(r.from_person_id), child = byId.get(r.to_person_id);
      if (!parent || !child) continue;
      const pb = yearOf(parent.birth_date), cb = yearOf(child.birth_date), pd = yearOf(parent.death_date);
      if (pb && cb) {
        const age = cb - pb;
        if (age < 0) issues.push({ code: 'child-before-parent', personId: child.id, name: fullName(child), detail: fullName(parent) });
        else if (age < 13) issues.push({ code: 'parent-too-young', personId: parent.id, name: fullName(parent), detail: age + ' — ' + fullName(child) });
        else if (age > 70) issues.push({ code: 'parent-too-old', personId: parent.id, name: fullName(parent), detail: age + ' — ' + fullName(child) });
      }
      // Ребёнок, родившийся более чем через год после смерти родителя.
      if (pd && cb && cb > pd + 1 && parent.sex !== 'female') {
        issues.push({ code: 'born-after-parent-death', personId: child.id, name: fullName(child), detail: fullName(parent) });
      }
    }

    // У человека больше двух родителей — почти всегда ошибка связей.
    const parentsCount = new Map();
    for (const r of rels.filter(r => r.relation_type === 'parent')) {
      parentsCount.set(r.to_person_id, (parentsCount.get(r.to_person_id) || 0) + 1);
    }
    for (const [personId, count] of parentsCount) {
      if (count > 2) {
        const p = byId.get(personId);
        issues.push({ code: 'too-many-parents', personId, name: p ? fullName(p) : '—', detail: String(count) });
      }
    }

    res.json({ issues, checked: people.length });
  } catch (e) { next(e); }
});

// Имя для сравнения: без регистра, «ё» как «е», только буквы (нужно совпадениям деревьев).
const normalize = v => String(v || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я]/gi, '');

// ==================== Кто кому кем приходится ====================
// Путь ищется поиском в ширину по связям в обе стороны; каждый шаг помечен
// как «вверх» (к родителю), «вниз» (к ребёнку) или «супруг».
router.get('/trees/:treeId/kinship', ...heavy.kinship, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const from = String(req.query.from || ''), to = String(req.query.to || '');
    if (!from || !to) return res.status(400).json({ error: 'FROM_AND_TO_REQUIRED' });
    if (from === to) return res.json({ path: [], relation: 'self' });

    const people = await loadPeople(treeId(req));
    const byId = new Map(people.map(p => [p.id, p]));
    const { rows: rels } = await getDb().query('select * from relationships where tree_id=$1 and deleted_at is null', [treeId(req)]);

    const edges = new Map();
    const addEdge = (a, b, kind) => {
      if (!edges.has(a)) edges.set(a, []);
      edges.get(a).push({ to: b, kind });
    };
    for (const r of rels) {
      if (r.relation_type === 'parent') {
        addEdge(r.to_person_id, r.from_person_id, 'up');
        addEdge(r.from_person_id, r.to_person_id, 'down');
      } else if (r.relation_type === 'spouse') {
        addEdge(r.from_person_id, r.to_person_id, 'spouse');
        addEdge(r.to_person_id, r.from_person_id, 'spouse');
      }
    }

    const prev = new Map([[from, null]]);
    const queue = [from];
    let found = false;
    while (queue.length) {
      const cur = queue.shift();
      if (cur === to) { found = true; break; }
      for (const e of edges.get(cur) || []) {
        if (prev.has(e.to)) continue;
        prev.set(e.to, { from: cur, kind: e.kind });
        queue.push(e.to);
      }
    }
    if (!found) return res.json({ path: null, relation: 'none' });

    const steps = [];
    let cur = to;
    while (prev.get(cur)) {
      const step = prev.get(cur);
      const person = byId.get(cur);
      steps.unshift({ personId: cur, name: person ? fullName(person) : '—', kind: step.kind });
      cur = step.from;
    }
    const up = steps.filter(s => s.kind === 'up').length;
    const down = steps.filter(s => s.kind === 'down').length;
    const spouse = steps.filter(s => s.kind === 'spouse').length;
    res.json({
      path: steps,
      start: { id: from, name: byId.get(from) ? fullName(byId.get(from)) : '—' },
      end: { id: to, name: byId.get(to) ? fullName(byId.get(to)) : '—' },
      up, down, spouse
    });
  } catch (e) { next(e); }
});

// ==================== Статистика древа ====================
router.get('/trees/:treeId/stats', ...heavy.stats, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const people = await loadPeople(treeId(req));
    const { rows: rels } = await getDb().query('select * from relationships where tree_id=$1 and deleted_at is null', [treeId(req)]);
    const docs = (await getDb().query('select count(*)::int as n from documents where tree_id=$1', [treeId(req)])).rows[0].n;

    const surnames = {};
    let living = 0, deceased = 0, male = 0, female = 0;
    const lifespans = [];
    let earliest = null, latest = null;

    for (const p of people) {
      const s = (p.surname || '').trim();
      if (s) surnames[s] = (surnames[s] || 0) + 1;
      if (p.death_date) deceased++; else living++;
      if (p.sex === 'male') male++; else if (p.sex === 'female') female++;
      const b = yearOf(p.birth_date), d = yearOf(p.death_date);
      if (b && d && d >= b && d - b <= 115) lifespans.push(d - b);
      if (b) {
        if (earliest === null || b < earliest) earliest = b;
        if (latest === null || b > latest) latest = b;
      }
    }

    // Поколения: длина самой длинной цепочки родитель→ребёнок.
    const childrenOf = new Map();
    const hasParent = new Set();
    for (const r of rels.filter(r => r.relation_type === 'parent')) {
      if (!childrenOf.has(r.from_person_id)) childrenOf.set(r.from_person_id, []);
      childrenOf.get(r.from_person_id).push(r.to_person_id);
      hasParent.add(r.to_person_id);
    }
    const depthCache = new Map();
    function depth(id, guard) {
      if (depthCache.has(id)) return depthCache.get(id);
      if (guard.has(id)) return 1;
      guard.add(id);
      let best = 1;
      for (const child of childrenOf.get(id) || []) best = Math.max(best, 1 + depth(child, guard));
      guard.delete(id);
      depthCache.set(id, best);
      return best;
    }
    let generations = 0;
    for (const p of people) if (!hasParent.has(p.id)) generations = Math.max(generations, depth(p.id, new Set()));

    res.json({
      people: people.length,
      relationships: rels.length,
      documents: docs,
      living, deceased, male, female,
      generations,
      averageLifespan: lifespans.length ? Math.round(lifespans.reduce((a, b) => a + b, 0) / lifespans.length) : null,
      earliestBirth: earliest,
      latestBirth: latest,
      topSurnames: Object.entries(surnames).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }))
    });
  } catch (e) { next(e); }
});

// ==================== Совпадения с чужими деревьями ====================
// Ищем одного и того же человека в деревьях других пользователей: совпадение
// по имени и фамилии, год рождения либо совпадает, либо не указан.
//
// Чужие люди берутся только из публичных деревьев, без скрытых владельцем
// (privacy_status = 'private') и только умершие: у живого человека имя и год
// рождения — это и есть то, что чужим показывать нельзя (аудит 01.10.2026,
// п. 2). Условие «умер» должно совпадать с privacy.js::isLiving: смерть
// учитывается только при дате, а не по событию death без даты.
router.get('/trees/:treeId/tree-matches', ...heavy.treeMatches, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const mine = await loadPeople(treeId(req));
    const { rows: others } = await getDb().query(
      `select p.id, p.tree_id, t.name as tree_name, u.name as owner_name,
              n.given_name, n.surname, n.patronymic,
              b.date_original as birth_date
       from persons p
       join trees t on t.id = p.tree_id
       join users u on u.id = t.owner_id
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join events b on b.person_id = p.id and b.event_type = 'birth'
       where p.tree_id <> $1 and t.owner_id <> $2 and p.deleted_at is null
         and t.visibility = 'public'
         and p.privacy_status <> $3
         and (p.living_status = 'deceased'
              or exists (select 1 from events d
                         where d.person_id = p.id
                           and d.event_type = 'death'
                           and d.date_original is not null))`,
      [treeId(req), req.user.id, PRIVACY_PRIVATE]
    );

    const index = new Map();
    for (const o of others) {
      const key = normalize(o.given_name) + '|' + normalize(o.surname);
      if (!key.replace('|', '')) continue;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(o);
    }

    const matches = [];
    for (const p of mine) {
      const key = normalize(p.given_name) + '|' + normalize(p.surname);
      if (!normalize(p.given_name) || !normalize(p.surname)) continue;
      for (const o of index.get(key) || []) {
        const my = yearOf(p.birth_date), their = yearOf(o.birth_date);
        if (my && their && Math.abs(my - their) > 1) continue;
        matches.push({
          personId: p.id,
          name: fullName(p),
          birth: p.birth_date,
          match: {
            name: [o.given_name, o.patronymic, o.surname].filter(Boolean).join(' ').trim(),
            birth: o.birth_date,
            treeName: o.tree_name,
            ownerName: o.owner_name
          },
          confidence: my && their ? (my === their ? 95 : 80) : 60
        });
      }
    }
    matches.sort((a, b) => b.confidence - a.confidence);
    res.json({ matches: matches.slice(0, 200) });
  } catch (e) { next(e); }
});

export default router;
