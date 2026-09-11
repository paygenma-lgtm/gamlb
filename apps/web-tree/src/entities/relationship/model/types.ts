/**
 * Связи между людьми. В базе это плоская таблица relationships:
 * одна строка — одно направленное отношение. Родитель/ребёнок задаётся
 * единственным типом `parent` (from = родитель, to = ребёнок), поэтому
 * «мать» и «отец» — не поля человека, а вывод из связей и пола родителя.
 */

/** Тип связи, как он лежит в relationships.relation_type. */
export type RelationType = 'parent' | 'spouse' | 'sibling';

/** Ответ GET /api/trees/:treeId/relationships (одна строка). */
export interface RelationshipDto {
  id: string;
  tree_id: string;
  from_person_id: string;
  to_person_id: string;
  relation_type: string;
  marriage_date: string | null;
  marriage_place: string | null;
  status: string | null;
  created_at: string;
}

/** Связь в терминах приложения. */
export interface Relationship {
  id: string;
  treeId: string;
  /** Для `parent` — родитель; для `spouse`/`sibling` направление смысла не несёт. */
  fromPersonId: string;
  /** Для `parent` — ребёнок. */
  toPersonId: string;
  type: RelationType;
  marriageDate?: string;
  marriagePlace?: string;
  status?: string;
  createdAt: string;
}

/** Тело POST /api/trees/:treeId/relationships. */
export interface RelationshipInput {
  fromPersonId: string;
  toPersonId: string;
  relationType: RelationType;
}
