import { useId, useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Person } from '@/entities/person/model/types';
import { shownName } from '@/entities/person/model/mappers';
import { useLang } from '@/shared/i18n/useLang';
import { dnaKeys, fetchDnaMatches } from '../api/dnaApi';
import { mergeMatches } from '../model/dnaBadges';
import type { DnaMatchLite } from '../model/dnaBadges';
import { useDnaProfileState } from '../model/useDnaProfiles';

interface Props {
  readonly treeId: string;
  /** Человек, чьи совпадения показаны; null — его уже нет в дереве. */
  readonly person: Person | null;
  readonly onClose: () => void;
}

/**
 * Страница со всеми ДНК-совпадениями человека (слова владельца 17.10.2026).
 *
 * Список собирается из всех наборов человека. Показаны только имя, сантиморганы,
 * сегменты, предполагаемое родство и вилка возраста: название чужого дерева,
 * имя его владельца и общие фамилии не выводятся — по ним можно узнать
 * скрытого живого человека. Страница только читает данные.
 */
export function DnaMatchesPage({ treeId, person, onClose }: Props) {
  const { t } = useLang();
  const titleId = useId();
  const { dna, isLoading: profilesLoading } = useDnaProfileState(treeId, true);
  const profileIds = useMemo(() => (person ? dna.get(person.id)?.profileIds ?? [] : []), [dna, person]);

  const results = useQueries({
    queries: profileIds.map((profileId) => ({
      queryKey: dnaKeys.matches(treeId, [profileId]),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchDnaMatches(treeId, profileId, signal),
      staleTime: 0,
      retry: false
    }))
  });

  const loading = profilesLoading || results.some((result) => result.isLoading);
  const failed = results.some((result) => result.isError);
  const matches = useMemo(
    () => mergeMatches<DnaMatchLite>(results.map((result) => result.data ?? [])),
    // Состав результатов меняется вместе с данными запросов.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results.map((result) => result.dataUpdatedAt).join('|')]
  );

  const personName = person ? shownName(person, { noName: t('card.noName'), hidden: t('card.hidden') }) : '';

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-0 flex-col bg-ink text-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-white/[.16] bg-white/[.06] px-3 py-1.5 text-sm text-[#cfe0ec]"
        >
          {t('dna.back')}
        </button>
        <h2 id={titleId} className="text-lg font-semibold">
          {t('dna.title')}
          {personName ? <span className="font-normal text-white/70"> — {personName}</span> : null}
        </h2>
        {!loading && !failed ? (
          <span className="text-sm text-white/60">
            {matches.length} {t('dna.count')}
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {loading ? (
          <p className="py-8 text-center text-white/60">{t('dna.loading')}</p>
        ) : failed ? (
          <div className="py-8 text-center text-white/70">
            <p>{t('dna.failed')}</p>
            <button
              type="button"
              onClick={() => results.forEach((result) => void result.refetch())}
              className="mt-3 rounded-lg border border-white/[.16] bg-white/[.06] px-3 py-1.5 text-sm text-[#cfe0ec]"
            >
              {t('dna.retry')}
            </button>
          </div>
        ) : matches.length === 0 ? (
          <p className="py-8 text-center text-white/60">{t('dna.empty')}</p>
        ) : (
          <ul className="mx-auto grid max-w-4xl gap-2">
            {matches.map((match) => (
              <li key={match.id}>
                <MatchRow match={match} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Строка совпадения: имя, метки и цифры. */
function MatchRow({ match }: { match: DnaMatchLite }) {
  const { t } = useLang();
  const age = match.ageFrom !== null && match.ageTo !== null ? `${match.ageFrom}–${match.ageTo}` : null;
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[15px]">{match.name || t('dna.noName')}</span>
        {match.isNew ? (
          <span className="rounded-full border border-accent/70 px-2 text-xs text-accent">{t('dna.new')}</span>
        ) : null}
        {match.inMyTree ? (
          <span className="rounded-full border border-white/20 px-2 text-xs text-white/70">{t('dna.inMyTree')}</span>
        ) : null}
      </div>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/70">
        {match.sharedCm !== null ? (
          <div className="flex gap-1">
            <dt>{t('dna.sharedCm')}:</dt>
            <dd className="text-accent">{match.sharedCm}</dd>
          </div>
        ) : null}
        {match.sharedSegments !== null ? (
          <div className="flex gap-1">
            <dt>{t('dna.segments')}:</dt>
            <dd>{match.sharedSegments}</dd>
          </div>
        ) : null}
        {match.estimatedRelationship ? (
          <div className="flex gap-1">
            <dt>{t('dna.relationship')}:</dt>
            <dd>{match.estimatedRelationship}</dd>
          </div>
        ) : null}
        {age ? (
          <div className="flex gap-1">
            <dt>{t('dna.age')}:</dt>
            <dd>{age}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
