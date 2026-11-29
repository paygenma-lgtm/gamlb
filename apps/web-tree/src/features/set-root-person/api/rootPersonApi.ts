import { apiFetch } from '@/shared/api/client';

/** PATCH /api/trees/:treeId — назначает главное лицо дерева (только владелец). */
export async function setRootPerson(treeId: string, personId: string): Promise<void> {
  await apiFetch(`/trees/${treeId}`, { method: 'PATCH', body: { rootPersonId: personId } });
}
