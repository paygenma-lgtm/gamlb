import { apiFetch } from '@/shared/api/client';

/** Кому открыт доступ к дереву: строка ответа `GET /trees/:id/access`. */
export interface AccessEntry {
  readonly user_id: string;
  readonly email: string;
  readonly name: string | null;
  readonly created_at: string;
}

interface AccessResponse {
  access: AccessEntry[];
}

export const accessKeys = {
  all: (treeId: string) => ['tree-access', treeId] as const
};

export async function fetchAccess(treeId: string, signal?: AbortSignal): Promise<AccessEntry[]> {
  const body = await apiFetch<AccessResponse>(`/trees/${encodeURIComponent(treeId)}/access`, {
    ...(signal ? { signal } : {})
  });
  return body.access;
}

/** Открывает доступ зарегистрированному пользователю по его почте. */
export async function grantAccess(treeId: string, email: string): Promise<void> {
  await apiFetch<unknown>(`/trees/${encodeURIComponent(treeId)}/access`, {
    method: 'POST',
    body: { email }
  });
}

export async function revokeAccess(treeId: string, userId: string): Promise<void> {
  await apiFetch<unknown>(`/trees/${encodeURIComponent(treeId)}/access/${encodeURIComponent(userId)}`, {
    method: 'DELETE'
  });
}
