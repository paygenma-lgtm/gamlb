// Инструменты по древу: проверка согласованности, дубликаты, степень родства,
// статистика и совпадения с деревьями других пользователей.
import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb, withTransaction } from './db.js';
import { logActivity } from './home.js';
import { writeAuditEntry } from './auditLog.js';
import { lockOwnedTree } from './treeAudit.js';
import { personSnapshot } from './changeLog.js';
import { PRIVACY_PRIVATE } from './privacy.js';
import { assertPersonsInTree } from './treeScope.js';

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


// Родство словами между двумя людьми одного древа. Используется и разделом
// «Кто кому кем приходится», и карточкой ДНК-совпадения.
// Возвращается ключ перевода: подпись зависит от языка и пола.
export async function relationKeyBetween(tid, fromPersonId, toPersonId) {
  if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) return null;
  const { rows: rels } = await getDb().query('select * from relationships where tree_id=$1 and deleted_at is null', [tid]);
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
  const prev = new Map([[fromPersonId, null]]);
  const queue = [fromPersonId];
  let found = false;
  while (queue.length) {
    const cur = queue.shift();
    if (cur === toPersonId) { found = true; break; }
    for (const e of edges.get(cur) || []) {
      if (prev.has(e.to)) continue;
      prev.set(e.to, { from: cur, kind: e.kind });
      queue.push(e.to);
    }
  }
  if (!found) return null;

  let up = 0, down = 0, spouse = 0, cur = toPersonId;
  while (prev.get(cur)) {
    const step = prev.get(cur);
    if (step.kind === 'up') up++; else if (step.kind === 'down') down++; else spouse++;
    cur = step.from;
  }

  const sex = (await getDb().query('select sex from persons where id=$1', [toPersonId])).rows[0];
  const male = sex && sex.sex === 'male';
  const female = sex && sex.sex === 'female';
  const pick = (m, f, n) => (male ? m : female ? f : n);

  if (spouse === 1 && up === 0 && down === 0) return pick('rel-husband', 'rel-wife', 'rel-spouse');
  if (up === 1 && down === 0) return pick('rel-father', 'rel-mother', 'rel-parent');
  if (up === 0 && down === 1) return pick('rel-son', 'rel-daughter', 'rel-child');
  if (up === 1 && down === 1) return pick('rel-brother', 'rel-sister', 'rel-sibling');
  if (up === 2 && down === 0) return pick('rel-grandfather', 'rel-grandmother', 'rel-grandparent');
  if (up === 0 && down === 2) return pick('rel-grandson', 'rel-granddaughter', 'rel-grandchild');
  if (up === 1 && down === 2) return pick('rel-nephew', 'rel-niece', 'rel-nephew-niece');
  if (up === 2 && down === 1) return pick('rel-uncle', 'rel-aunt', 'rel-uncle-aunt');
  if (up === 2 && down === 2) return 'rel-cousin';
  if (up === 3 && down === 3) return 'rel-second-cousin';
  if (up >= 3 && down === 0) return 'rel-ancestor';
  if (up === 0 && down >= 3) return 'rel-descendant';
  return 'rel-relative';
}

// ==================== Проверка согласованности ====================
router.get('/trees/:treeId/consistency', async (req, res, next) => {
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

// ==================== Поиск дубликатов ====================
const normalize = v => String(v || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я]/gi, '');

router.get('/trees/:treeId/duplicates', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const people = await loadPeople(treeId(req));
    const pairs = [];
    for (let i = 0; i < people.length; i++) {
      for (let j = i + 1; j < people.length; j++) {
        const a = people[i], b = people[j];
        const sameGiven = normalize(a.given_name) && normalize(a.given_name) === normalize(b.given_name);
        const sameSurname = normalize(a.surname) === normalize(b.surname);
        if (!sameGiven || !sameSurname) continue;
        const ay = yearOf(a.birth_date), by = yearOf(b.birth_date);
        // Год рождения совпадает, отличается на год или не указан ни у одного.
        let score = 60;
        if (ay && by) {
          if (ay === by) score = 95;
          else if (Math.abs(ay - by) === 1) score = 80;
          else continue;
        }
        if (normalize(a.patronymic) && normalize(a.patronymic) === normalize(b.patronymic)) score = Math.min(99, score + 5);
        pairs.push({ score, a: { id: a.id, name: fullName(a), birth: a.birth_date }, b: { id: b.id, name: fullName(b), birth: b.birth_date } });
      }
    }
    pairs.sort((x, y) => y.score - x.score);
    res.json({ duplicates: pairs.slice(0, 100) });
  } catch (e) { next(e); }
});

// Слияние: связи и документы второго переносятся на первого, второй удаляется.
router.post('/trees/:treeId/duplicates/merge', async (req, res, next) => {
  try {
    const d = z.object({ keepId: z.string().uuid(), removeId: z.string().uuid() }).parse(req.body);
    if (d.keepId === d.removeId) return res.status(400).json({ error: 'SAME_PERSON' });
    // Оба человека — из этого дерева: иначе запрос ниже, стирающий записи
    // семьи без условия на дерево, задел бы чужое дерево.
    await withTransaction(async c => {
      const tree = await lockOwnedTree(c, treeId(req), req.user.id);
      const people = (await c.query(
        'select id, deleted_at from persons where tree_id=$1 and id=any($2::uuid[]) order by id for update',
        [treeId(req), [d.keepId, d.removeId]]
      )).rows;
      if (people.length !== 2) { const e = new Error('PERSON_NOT_FOUND'); e.status = 404; throw e; }
      const participants = [];
      for (const p of people) participants.push({ id: p.id, deletedAt: p.deleted_at,
        profile: await personSnapshot(c, p.id) });
      const before = { rootPersonId: tree.root_person_id, participants,
        relationships: (await c.query(
          `select id, from_person_id, to_person_id, relation_type, marriage_date, marriage_place, status, deleted_at
           from relationships where tree_id=$1 and deleted_at is null
             and (from_person_id=$2 or to_person_id=$2 or from_person_id=to_person_id)
           order by id for update`, [treeId(req), d.removeId]
        )).rows,
        documents: (await c.query('select id, person_id from documents where tree_id=$1 and person_id=$2 order by id for update', [treeId(req), d.removeId])).rows,
        dnaProfiles: (await c.query('select id, person_id from dna_profiles where tree_id=$1 and person_id=$2 order by id for update', [treeId(req), d.removeId])).rows,
        events: (await c.query('select id, person_id, event_type from events where tree_id=$1 and person_id=$2 order by id for update', [treeId(req), d.removeId])).rows,
        familyMembers: (await c.query('select family_id, person_id, role from family_members where person_id=$1 order by family_id for update', [d.removeId])).rows };
      const movedFrom = await c.query('update relationships set from_person_id=$1 where from_person_id=$2 and tree_id=$3 and deleted_at is null returning id', [d.keepId, d.removeId, treeId(req)]);
      const movedTo = await c.query('update relationships set to_person_id=$1 where to_person_id=$2 and tree_id=$3 and deleted_at is null returning id', [d.keepId, d.removeId, treeId(req)]);
      const documents = await c.query('update documents set person_id=$1 where person_id=$2 and tree_id=$3 returning id, person_id', [d.keepId, d.removeId, treeId(req)]);
      const dnaProfiles = await c.query('update dna_profiles set person_id=$1 where person_id=$2 and tree_id=$3 returning id, person_id', [d.keepId, d.removeId, treeId(req)]);
      // События переносим только те, которых у оставляемого ещё нет.
      const events = await c.query(
        `update events e set person_id=$1
         where e.person_id=$2 and e.tree_id=$3
           and not exists (select 1 from events x where x.person_id=$1 and x.event_type=e.event_type)
         returning e.id, e.person_id, e.event_type`,
        [d.keepId, d.removeId, treeId(req)]
      );
      // Поглощённый помечается удалённым, а не стирается (миграция 017):
      // так ошибочное слияние можно откатить. Проекция семей — производные
      // данные, прежде их стирал каскад внешнего ключа.
      const removedPerson = await c.query('update persons set deleted_at=now() where id=$1 and tree_id=$2 and deleted_at is null returning id, deleted_at', [d.removeId, treeId(req)]);
      const removedMembers = await c.query('delete from family_members where person_id=$1 returning family_id, person_id, role', [d.removeId]);
      const root = await c.query('update trees set root_person_id=$1 where id=$2 and root_person_id=$3 returning root_person_id', [d.keepId, treeId(req), d.removeId]);
      // Связь человека с самим собой после переноса бессмысленна.
      const selfLinks = await c.query('update relationships set deleted_at=now() where from_person_id = to_person_id and tree_id=$1 and deleted_at is null returning id', [treeId(req)]);
      const changedIds = [...new Set([...movedFrom.rows, ...movedTo.rows, ...selfLinks.rows].map(r => r.id))];
      const changed = changedIds.length || documents.rowCount || dnaProfiles.rowCount || events.rowCount
        || removedPerson.rowCount || removedMembers.rowCount || root.rowCount;
      if (changed) {
        const relationships = changedIds.length ? (await c.query(
          `select id, from_person_id, to_person_id, relation_type, marriage_date, marriage_place, status, deleted_at
           from relationships where tree_id=$1 and id=any($2::uuid[]) order by id`, [treeId(req), changedIds]
        )).rows : [];
        await writeAuditEntry({ actorId: req.user.id, action: 'PERSON_MERGED', targetType: 'person',
          targetId: d.keepId, treeId: treeId(req), details: {
            operationId: crypto.randomUUID(), keepId: d.keepId, removeId: d.removeId, before,
            after: { rootPersonId: root.rows[0]?.root_person_id ?? tree.root_person_id,
              removedPerson: removedPerson.rows[0] || null, relationships,
              documents: documents.rows, dnaProfiles: dnaProfiles.rows, events: events.rows,
              removedFamilyMembers: removedMembers.rows }
          } }, c);
      }
    });

    await logActivity({ treeId: treeId(req), userId: req.user.id, action: 'merge', entityType: 'person', entityId: d.keepId });
    res.json({ ok: true });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// ==================== Кто кому кем приходится ====================
// Путь ищется поиском в ширину по связям в обе стороны; каждый шаг помечен
// как «вверх» (к родителю), «вниз» (к ребёнку) или «супруг».
router.get('/trees/:treeId/kinship', async (req, res, next) => {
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
router.get('/trees/:treeId/stats', async (req, res, next) => {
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
// п. 2). Условие «умер» то же, что в privacy.js isLiving: есть событие
// смерти либо living_status = 'deceased'.
router.get('/trees/:treeId/tree-matches', async (req, res, next) => {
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
                         where d.person_id = p.id and d.event_type = 'death'))`,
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
