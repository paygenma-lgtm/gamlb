import { apiFetch } from '@/shared/api/client';
import { toMatchLite, toProfileLite } from '../model/dnaBadges';
import type { DnaMatchLite, DnaProfileLite } from '../model/dnaBadges';

/** Ключи кеша TanStack Query. */
export const dnaKeys = {
  profiles: (treeId: string) => ['dna-profiles', treeId] as const,
  matches: (treeId: string, profileIds: readonly string[]) => ['dna-matches', treeId, ...profileIds] as const
};

/** GET /api/trees/:treeId/dna/profiles — доступен только владельцу дерева. */
export async function fetchDnaProfiles(treeId: string, signal?: AbortSignal): Promise<DnaProfileLite[]> {
  const body = await apiFetch<{ profiles: Record<string, unknown>[] }>(`/trees/${treeId}/dna/profiles`, {
    ...(signal ? { signal } : {})
  });
  return body.profiles.map(toProfileLite);
}

/** GET /api/trees/:treeId/dna/profiles/:profileId/matches */
export async function fetchDnaMatches(treeId: string, profileId: string, signal?: AbortSignal): Promise<DnaMatchLite[]> {
  const body = await apiFetch<{ matches: Record<string, unknown>[] }>(
    `/trees/${treeId}/dna/profiles/${profileId}/matches`,
    { ...(signal ? { signal } : {}) }
  );
  return body.matches.map(toMatchLite);
}
