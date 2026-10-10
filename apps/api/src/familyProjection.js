// Проекция связей из relationships в семейную модель (families/family_members).
//
// Режим двойной записи: relationships остаётся источником для всего
// существующего кода (виджет древа, кабинет, экспорт GEDCOM, backup),
// а семьи заполняются параллельно, чтобы на них могли работать
// closure-таблица и новый кабинет.
//
// Все функции принимают клиента транзакции первым аргументом:
// запись связи и её проекция должны быть атомарны.

const PARTNER = 'partner';
const CHILD = 'child';

export async function findPartnerFamily(c, treeId, personA, personB) {
  const { rows } = await c.query(
    `select fm1.family_id
       from family_members fm1
       join family_members fm2 on fm2.family_id = fm1.family_id
       join families f on f.id = fm1.family_id
      where f.tree_id = $1
        and fm1.person_id = $2 and fm1.role = 'partner'
        and fm2.person_id = $3 and fm2.role = 'partner'
      limit 1`,
    [treeId, personA, personB]
  );
  return rows[0] ? rows[0].family_id : null;
}

export async function ensurePartnerFamily(c, treeId, personA, personB) {
  const existing = await findPartnerFamily(c, treeId, personA, personB);
  if (existing) return existing;

  const { rows } = await c.query(
    'insert into families(tree_id, family_type) values($1,$2) returning id',
    [treeId, 'partnership']
  );
  const familyId = rows[0].id;
  await c.query(
    `insert into family_members(family_id, person_id, role)
     values($1,$2,$3),($1,$4,$3)
     on conflict do nothing`,
    [familyId, personA, PARTNER, personB]
  );
  return familyId;
}

// Семья, в которой человек выступает партнёром (то есть родителем).
// Если их несколько, берётся самая ранняя: однозначного правила нет,
// такие случаи требуют ручной проверки.
export async function findParentFamily(c, treeId, parentId) {
  const { rows } = await c.query(
    `select fm.family_id
       from family_members fm
       join families f on f.id = fm.family_id
      where f.tree_id = $1 and fm.person_id = $2 and fm.role = 'partner'
      order by f.id
      limit 1`,
    [treeId, parentId]
  );
  return rows[0] ? rows[0].family_id : null;
}

export async function ensureParentFamily(c, treeId, parentId) {
  const existing = await findParentFamily(c, treeId, parentId);
  if (existing) return existing;

  const { rows } = await c.query(
    'insert into families(tree_id, family_type) values($1,$2) returning id',
    [treeId, 'single_parent']
  );
  const familyId = rows[0].id;
  await c.query(
    'insert into family_members(family_id, person_id, role) values($1,$2,$3) on conflict do nothing',
    [familyId, parentId, PARTNER]
  );
  return familyId;
}

export async function addChild(c, familyId, childId, childRelation = 'biological') {
  await c.query(
    `insert into family_members(family_id, person_id, role, child_relation)
     values($1,$2,$3,$4)
     on conflict do nothing`,
    [familyId, childId, CHILD, childRelation]
  );
}

// Родительская семья, в которой человек числится ребёнком.
export async function findChildFamily(c, treeId, personId) {
  const { rows } = await c.query(
    `select fm.family_id
       from family_members fm
       join families f on f.id = fm.family_id
      where f.tree_id = $1 and fm.person_id = $2 and fm.role = 'child'
      order by f.id
      limit 1`,
    [treeId, personId]
  );
  return rows[0] ? rows[0].family_id : null;
}

// Дата и место брака хранятся событием семьи (events.family_id).
// marriage_place остаётся текстом в description: привязка к places
// требует геокодирования и делается отдельно.
export async function syncMarriageEvent(c, relationship) {
  if (String(relationship.relation_type).toLowerCase() !== 'spouse') return;
  // Событие повторяет связь: пустая строка — это «пусто». Стёртые в форме
  // дата и место очищаются и в событии (до 10.10 пустые значения событие не
  // трогали, и старая дата оставалась).
  const date = relationship.marriage_date || null;
  const place = relationship.marriage_place || null;

  const familyId = await findPartnerFamily(
    c,
    relationship.tree_id,
    relationship.from_person_id,
    relationship.to_person_id
  );
  if (!familyId) return;

  const { rows } = await c.query(
    "select id from events where family_id=$1 and event_type='marriage' limit 1",
    [familyId]
  );

  if (rows[0]) {
    await c.query(
      `update events
          set date_original = $1,
              description   = $2
        where id = $3`,
      [date, place, rows[0].id]
    );
  } else if (date !== null || place !== null) {
    await c.query(
      `insert into events(tree_id, family_id, event_type, date_original, description)
       values($1,$2,'marriage',$3,$4)`,
      [relationship.tree_id, familyId, date, place]
    );
  }
}

// Создание связи -> отражение в семьях.
//
// parent : from — родитель, to — ребёнок (подтверждено по живым данным)
// child  : зеркальный случай, from — ребёнок, to — родитель
// spouse : пара партнёров
// sibling: в семейной модели отдельной связи нет, второй человек
//          добавляется ребёнком в ту же родительскую семью
export async function projectRelationship(c, params) {
  const { treeId, fromPersonId, toPersonId, relationType } = params;
  const type = String(relationType).toLowerCase();

  if (type === 'spouse') {
    await ensurePartnerFamily(c, treeId, fromPersonId, toPersonId);
    return;
  }

  if (type === 'parent') {
    const familyId = await ensureParentFamily(c, treeId, fromPersonId);
    await addChild(c, familyId, toPersonId);
    return;
  }

  if (type === 'child') {
    const familyId = await ensureParentFamily(c, treeId, toPersonId);
    await addChild(c, familyId, fromPersonId);
    return;
  }

  if (type === 'sibling') {
    const fromFamily = await findChildFamily(c, treeId, fromPersonId);
    if (fromFamily) {
      await addChild(c, fromFamily, toPersonId);
      return;
    }
    const toFamily = await findChildFamily(c, treeId, toPersonId);
    if (toFamily) {
      await addChild(c, toFamily, fromPersonId);
    }
  }
}

// Проверяет, остались ли ещё связи, делающие человека ребёнком
// в этой семье. Вызывается уже ПОСЛЕ удаления строки relationships.
async function childStillLinked(c, treeId, familyId, childId) {
  const { rows } = await c.query(
    `select 1
       from family_members p
       join relationships r
         on r.tree_id = $1
        and r.deleted_at is null
        and (
              (lower(r.relation_type) = 'parent'
                and r.from_person_id = p.person_id and r.to_person_id = $3)
           or (lower(r.relation_type) = 'child'
                and r.to_person_id = p.person_id and r.from_person_id = $3)
        )
      where p.family_id = $2 and p.role = 'partner'
      limit 1`,
    [treeId, familyId, childId]
  );
  return rows.length > 0;
}

// Удаление связи -> снятие проекции.
//
// spouse : семья-пара удаляется, только если в ней нет детей.
//          Если дети есть, семья остаётся — она нужна как их
//          родительская пара, даже когда брак расторгнут.
// sibling: ничего не делает. Брат был выражен общей родительской
//          семьёй, и по какому основанию он туда попал, из строки
//          relationships уже не восстановить.
export async function unprojectRelationship(c, relationship) {
  const treeId = relationship.tree_id;
  const type = String(relationship.relation_type).toLowerCase();

  if (type === 'spouse') {
    const familyId = await findPartnerFamily(
      c,
      treeId,
      relationship.from_person_id,
      relationship.to_person_id
    );
    if (!familyId) return;

    const { rows } = await c.query(
      "select 1 from family_members where family_id=$1 and role='child' limit 1",
      [familyId]
    );
    if (rows.length === 0) {
      await c.query('delete from families where id=$1', [familyId]);
    }
    return;
  }

  if (type === 'parent' || type === 'child') {
    const parentId =
      type === 'parent' ? relationship.from_person_id : relationship.to_person_id;
    const childId =
      type === 'parent' ? relationship.to_person_id : relationship.from_person_id;

    const familyId = await findParentFamily(c, treeId, parentId);
    if (!familyId) return;

    if (await childStillLinked(c, treeId, familyId, childId)) return;

    await c.query(
      "delete from family_members where family_id=$1 and person_id=$2 and role='child'",
      [familyId, childId]
    );
  }
}

// Импорт GEDCOM: семья создаётся напрямую, без промежуточных связей.
// Возвращает id семьи. В отличие от прежней логики, семья с одним
// известным родителем не пропускается.
export async function importGedcomFamily(c, treeId, partnerIds, childIds) {
  const partners = partnerIds.filter(Boolean);
  const children = childIds.filter(Boolean);
  if (partners.length === 0 && children.length === 0) return null;

  let familyId;
  if (partners.length >= 2) {
    familyId = await ensurePartnerFamily(c, treeId, partners[0], partners[1]);
    for (let i = 2; i < partners.length; i++) {
      await c.query(
        'insert into family_members(family_id, person_id, role) values($1,$2,$3) on conflict do nothing',
        [familyId, partners[i], PARTNER]
      );
    }
  } else if (partners.length === 1) {
    const { rows } = await c.query(
      'insert into families(tree_id, family_type) values($1,$2) returning id',
      [treeId, 'single_parent']
    );
    familyId = rows[0].id;
    await c.query(
      'insert into family_members(family_id, person_id, role) values($1,$2,$3) on conflict do nothing',
      [familyId, partners[0], PARTNER]
    );
  } else {
    // Семья без указанных родителей: сохраняем как группу братьев
    // и сестёр, иначе связь между детьми будет потеряна.
    const { rows } = await c.query(
      'insert into families(tree_id, family_type) values($1,$2) returning id',
      [treeId, 'unknown_parents']
    );
    familyId = rows[0].id;
  }

  for (const childId of children) {
    await addChild(c, familyId, childId);
  }
  return familyId;
}
