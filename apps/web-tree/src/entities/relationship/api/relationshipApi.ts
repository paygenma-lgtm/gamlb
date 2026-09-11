import { apiFetch } from '@/shared/api/client';
import { toRelationship } from '../model/mappers';
import type { Relationship, RelationshipDto, RelationshipInput } from '../model/types';

export const relationshipKeys = {
  all: (treeId: string) => ['relationships', treeId] as const
};

/** GET /api/trees/:treeId/relationships */
export async function fetchRelationships(treeId: string, signal?: AbortSignal): Promise<Relationship[]> {
  const body = await apiFetch<{ relationships: RelationshipDto[] }>(`/trees/${treeId}/relationships`, {
    ...(signal ? { signal } : {})
  });
  return body.relationships.map(toRelationship).filter((r): r is Relationship => r !== null);
}

/** POST /api/trees/:treeId/relationships */
export async function createRelationship(treeId: string, input: RelationshipInput): Promise<void> {
  await apiFetch(`/trees/${treeId}/relationships`, { method: 'POST', body: input });
}

/** DELETE /api/trees/:treeId/relationships/:id */
export async function deleteRelationship(treeId: string, relationshipId: string): Promise<void> {
  await apiFetch(`/trees/${treeId}/relationships/${relationshipId}`, { method: 'DELETE' });
}
