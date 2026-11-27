import { apiFetch } from '@/shared/api/client';
import { toPerson } from '@/entities/person/model/mappers';
import type { Person, PersonDto } from '@/entities/person/model/types';
import { toRelationship } from '@/entities/relationship/model/mappers';
import type { Relationship, RelationshipDto } from '@/entities/relationship/model/types';

export const treeGraphKeys = {
  all: (treeId: string) => ['tree-graph', treeId] as const,
  window: (treeId: string, focus: string | null, depth: number) =>
    [...treeGraphKeys.all(treeId), focus ?? 'root', depth] as const
};

export interface TreeGraphWindow {
  readonly focus: string;
  readonly depth: number;
  readonly people: Person[];
  readonly relationships: Relationship[];
}

export async function fetchTreeGraphWindow(
  treeId: string,
  focus: string | null,
  depth: number,
  signal?: AbortSignal
): Promise<TreeGraphWindow> {
  const body = await apiFetch<{
    focus: string;
    depth: number;
    people: PersonDto[];
    relationships: RelationshipDto[];
  }>(`/trees/${treeId}/graph?depth=${depth}${focus ? `&focus=${encodeURIComponent(focus)}` : ''}`, {
    ...(signal ? { signal } : {})
  });
  return {
    focus: body.focus,
    depth: body.depth,
    people: body.people.map(toPerson),
    relationships: body.relationships
      .map(toRelationship)
      .filter((relationship): relationship is Relationship => relationship !== null)
  };
}
