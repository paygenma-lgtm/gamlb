import { useCallback, useState } from 'react';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { downloadGedcom, toGedcom } from '../lib/toGedcom';

interface Props {
  people: Person[];
  relationships: Relationship[];
  treeId: string;
  treeName?: string;
}

/**
 * Экспорт дерева. GEDCOM собирается на клиенте из уже загруженных данных —
 * файл получается мгновенно и не нагружает сервер. PDF печатается средствами
 * браузера: собственный генератор потянул бы отдельную библиотеку в бандл,
 * а печать в PDF доступна во всех целевых браузерах и уважает стили печати.
 */
export function ExportButtons({ people, relationships, treeName = 'GAMLB' }: Props) {
  const [busy, setBusy] = useState(false);

  const handleGedcom = useCallback(() => {
    setBusy(true);
    try {
      downloadGedcom(toGedcom(people, relationships, treeName));
    } finally {
      setBusy(false);
    }
  }, [people, relationships, treeName]);

  const handlePdf = useCallback(() => window.print(), []);

  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={handleGedcom}
        disabled={busy || people.length === 0}
        className="rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-50"
      >
        Экспорт GEDCOM
      </button>
      <button
        type="button"
        onClick={handlePdf}
        disabled={people.length === 0}
        className="rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-50"
      >
        Печать / PDF
      </button>
    </div>
  );
}
