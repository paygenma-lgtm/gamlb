// Согласие на сравнение ДНК (WORK_PLAN, Безопасность, 1.26): сравнивается и показывается только
// набор с флагом share_for_matching = true И активной записью в dna_consents.
import { getDb } from './db.js';

// Версия текста согласия, который видит пользователь (apps/web/src/features/dna/DnaView.jsx).
// Хранится в записи для истории; смена текста согласия не отзывает уже данные согласия.
// Формулировка текста требует проверки юристом.
export const DNA_CONSENT_VERSION = '2026-10-v1';

// SQL-условие «набор участвует в сравнении» для таблицы dna_profiles под псевдонимом alias.
export function sharingSql(alias) {
  if (!/^[a-z][a-z0-9_]*$/i.test(alias)) throw new Error('INVALID_ALIAS');
  return `(${alias}.share_for_matching is true and ${alias}.deleted_at is null and exists (select 1 from dna_consents c where c.profile_id = ${alias}.id and c.withdrawn_at is null))`;
}

export async function hasActiveConsent(profileId) {
  const { rows } = await getDb().query(
    'select 1 from dna_consents where profile_id = $1 and withdrawn_at is null',
    [profileId]
  );
  return rows.length > 0;
}
