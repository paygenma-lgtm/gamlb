import type { RelationType, Relationship, RelationshipDto } from './types';

const TYPES: readonly RelationType[] = ['parent', 'spouse', 'sibling'];

/** Преобразует строку API в доменную модель; неизвестный тип связи отбрасывается. */
export function toRelationship(dto: RelationshipDto): Relationship | null {
  if (!TYPES.includes(dto.relation_type as RelationType)) return null;
  return {
    id: dto.id,
    treeId: dto.tree_id,
    fromPersonId: dto.from_person_id,
    toPersonId: dto.to_person_id,
    type: dto.relation_type as RelationType,
    ...(dto.marriage_date ? { marriageDate: dto.marriage_date } : {}),
    ...(dto.marriage_place ? { marriagePlace: dto.marriage_place } : {}),
    ...(dto.status ? { status: dto.status } : {}),
    createdAt: dto.created_at
  };
}
