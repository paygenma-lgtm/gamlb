// First audit stage: existing tables only. Mandatory writes use the caller's
// transaction; errors propagate so the corresponding action cannot commit alone.
import { findPartnerFamily } from './familyProjection.js';

export async function lockOwnedTree(db, treeId, actorId) {
  const { rows } = await db.query(
    'select * from trees where id=$1 and owner_id=$2 for update', [treeId, actorId]
  );
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

// Preserve already committed source rows before their existing FK cascades run.
// INSERT SELECT keeps large histories out of application memory. This does not
// repair lost history or the legacy paths which write logs after their commit.
export async function archiveTreeHistory(db, treeId, operationId) {
  const changes = await db.query(
    `insert into audit_log(actor_id, action, target_type, target_id, tree_id, details)
     select actor_id, 'TREE_CHANGE_ARCHIVED', entity_type, entity_id::text, tree_id,
       jsonb_build_object('sourceLog', 'change_log', 'sourceId', id,
         'sourceCreatedAt', created_at, 'originalAction', action,
         'operationId', $2::text, 'before', before_state, 'after', after_state)
     from change_log where tree_id=$1`, [treeId, operationId]
  );
  const activity = await db.query(
    `insert into audit_log(actor_id, action, target_type, target_id, tree_id, details)
     select user_id, 'TREE_ACTIVITY_ARCHIVED', entity_type, entity_id::text, tree_id,
       jsonb_build_object('sourceLog', 'activity_log', 'sourceId', id,
         'sourceCreatedAt', created_at, 'originalAction', action,
         'operationId', $2::text, 'summary', summary)
     from activity_log where tree_id=$1`, [treeId, operationId]
  );
  return { changeLog: changes.rowCount, activityLog: activity.rowCount };
}

export async function relationshipAuditSnapshot(db, relationship) {
  let marriageEvents = [];
  if (String(relationship.relation_type).toLowerCase() === 'spouse') {
    const familyId = await findPartnerFamily(db, relationship.tree_id,
      relationship.from_person_id, relationship.to_person_id);
    if (familyId) marriageEvents = (await db.query(
      `select id, family_id, date_original, description from events
       where family_id=$1 and event_type='marriage' order by id`, [familyId]
    )).rows;
  }
  return { id: relationship.id, fromPersonId: relationship.from_person_id,
    toPersonId: relationship.to_person_id, relationType: relationship.relation_type,
    marriageDate: relationship.marriage_date, marriagePlace: relationship.marriage_place,
    status: relationship.status, marriageEvents };
}
