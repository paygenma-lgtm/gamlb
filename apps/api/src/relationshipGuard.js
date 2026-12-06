// Защита POST /trees/:treeId/relationships: чистые проверки без обращения к базе.

// Имя частичного уникального индекса активных связей (миграция 017).
export const ACTIVE_RELATIONSHIP_INDEX = 'relationships_active_uniq';

// Связь человека с самим собой не имеет смысла для родства и ломает проекцию семей.
export function relationshipInputError(d) {
  if (String(d.fromPersonId).toLowerCase() === String(d.toPersonId).toLowerCase()) return 'SELF_RELATION';
  return null;
}

// Дубль активной связи — только нарушение этого индекса; другие 23505 дублем не считаются.
export function isDuplicateRelationshipError(error) {
  return Boolean(error) && error.code === '23505' && error.constraint === ACTIVE_RELATIONSHIP_INDEX;
}

// Отказ триггера замыкания (миграции 013 и 045): связь замкнула бы цикл предков
// или сделала бы человека партнёром и ребёнком одной семьи. Это ошибка ввода.
export function isRelationshipCycleError(error) {
  if (!error || error.code !== 'P0001') return false;
  const message = String(error.message);
  return message.startsWith('cycle:') || message.includes('cannot be both partner and child');
}
