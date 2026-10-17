import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dnaKeys, fetchDnaProfiles } from '../api/dnaApi';
import { groupDnaByPerson } from './dnaBadges';
import type { PersonDna } from './dnaBadges';

const EMPTY: ReadonlyMap<string, PersonDna> = new Map();

/**
 * Сведения о ДНК по людям дерева и признак загрузки.
 *
 * Запрос идёт один раз на дерево и только у владельца: остальным сервер
 * ответил бы «не найдено». Ошибка (в том числе устаревшая роль) значки
 * просто скрывает: одна попытка, без повторов и без ошибки на холсте.
 */
export function useDnaProfileState(
  treeId: string | null,
  enabled: boolean
): { dna: ReadonlyMap<string, PersonDna>; isLoading: boolean } {
  const query = useQuery({
    queryKey: treeId ? dnaKeys.profiles(treeId) : ['dna-profiles', 'none'],
    queryFn: ({ signal }) => fetchDnaProfiles(treeId as string, signal),
    enabled: enabled && Boolean(treeId),
    staleTime: 30_000,
    retry: false
  });
  const dna = useMemo(() => (query.data ? groupDnaByPerson(query.data) : EMPTY), [query.data]);
  return { dna, isLoading: query.isLoading };
}

/** Только сведения по людям — для значков на карточках. */
export function useDnaProfiles(treeId: string | null, enabled: boolean): ReadonlyMap<string, PersonDna> {
  return useDnaProfileState(treeId, enabled).dna;
}
