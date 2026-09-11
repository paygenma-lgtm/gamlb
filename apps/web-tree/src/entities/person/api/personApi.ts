import { apiFetch } from '@/shared/api/client';
import { toPerson } from '../model/mappers';
import type { Person, PersonDto, PersonInput } from '../model/types';

/** Ключи кеша TanStack Query. Держим в одном месте, чтобы инвалидация не разъезжалась. */
export const personKeys = {
  all: (treeId: string) => ['people', treeId] as const
};

/** GET /api/trees/:treeId/people */
export async function fetchPeople(treeId: string, signal?: AbortSignal): Promise<Person[]> {
  const body = await apiFetch<{ people: PersonDto[] }>(`/trees/${treeId}/people`, { ...(signal ? { signal } : {}) });
  return body.people.map(toPerson);
}

/** POST /api/trees/:treeId/people — возвращает id созданной карточки. */
export async function createPerson(treeId: string, input: PersonInput): Promise<string> {
  const body = await apiFetch<{ person: { id: string } }>(`/trees/${treeId}/people`, {
    method: 'POST',
    body: input
  });
  return body.person.id;
}

/** PATCH /api/trees/:treeId/people/:personId */
export async function updatePerson(
  treeId: string,
  personId: string,
  input: Partial<PersonInput>
): Promise<void> {
  await apiFetch(`/trees/${treeId}/people/${personId}`, { method: 'PATCH', body: input });
}

/** DELETE /api/trees/:treeId/people/:personId — связи удаляются каскадом в базе. */
export async function deletePerson(treeId: string, personId: string): Promise<void> {
  await apiFetch(`/trees/${treeId}/people/${personId}`, { method: 'DELETE' });
}
