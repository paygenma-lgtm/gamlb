/**
 * Вспомогательные выборки по связям для боковой панели.
 *
 * Раскладка древа живёт в `sugiyamaLayout.ts` и работает с графом союзов;
 * здесь остались только три вопроса о родстве, на которые отвечает панель
 * персоны: кто родители, кто дети, кто супруги.
 */

import type { Relationship } from '@/entities/relationship/model/types';

/** Родители человека — выводятся из связей, отдельного поля в базе нет. */
export function parentsOf(personId: string, relationships: Relationship[]): string[] {
  return relationships.filter((r) => r.type === 'parent' && r.toPersonId === personId).map((r) => r.fromPersonId);
}

/** Дети человека. */
export function childrenOf(personId: string, relationships: Relationship[]): string[] {
  return relationships.filter((r) => r.type === 'parent' && r.fromPersonId === personId).map((r) => r.toPersonId);
}

/** Супруги человека. */
export function spousesOf(personId: string, relationships: Relationship[]): string[] {
  return relationships
    .filter((r) => r.type === 'spouse' && (r.fromPersonId === personId || r.toPersonId === personId))
    .map((r) => (r.fromPersonId === personId ? r.toPersonId : r.fromPersonId));
}
