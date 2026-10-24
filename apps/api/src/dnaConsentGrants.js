// Три отдельных согласия на ДНК-набор (миграция 031): rights и storage — при загрузке файла,
// disclosure — раскрытие владельца и дерева совпавшему. Согласие на сравнение — dnaConsent.js.
// Правила здесь чистые (без БД), чтобы проверяться тестами. Тексты согласий требуют проверки юристом.

export const GRANT_KINDS = ['rights', 'storage', 'disclosure'];
// Без этих двух согласий файл теста не принимается.
export const UPLOAD_KINDS = ['rights', 'storage'];

// Какие согласия не хватает для загрузки файла при данном наборе активных.
export function decideUploadConsent(activeKinds) {
  const have = new Set(activeKinds || []);
  const missing = UPLOAD_KINDS.filter((kind) => !have.has(kind));
  return { ok: missing.length === 0, missing };
}

// Показывать ли совпавшему владельца, название дерева и общие фамилии. Свои люди из своего
// дерева согласия не требуют; чужим — только если раскрытие дано у обеих сторон пары.
export function decideDisclosure({ inMyTree, own, other }) {
  if (inMyTree) return true;
  return own === true && other === true;
}

// Без раскрытия у чужого совпадения остаются имя (с прежним маскированием живых), сантиморганы
// и степень родства; уходят владелец, дерево и человек (их идентификаторы) и общие фамилии.
// matched_profile_id остаётся: интерфейс склеивает по нему зеркальные пары совпадений.
export function applyDisclosure(item) {
  return { ...item, matched_owner_name: null, matched_tree_name: null, matched_tree_id: null, matched_person_id: null, shared_surnames: [] };
}

// SQL-условие «у набора под псевдонимом alias активно согласие kind»; вид и псевдоним — по белому списку.
export function grantSql(alias, kind) {
  if (!/^[a-z][a-z0-9_]*$/i.test(alias)) throw new Error('INVALID_ALIAS');
  if (!GRANT_KINDS.includes(kind)) throw new Error('INVALID_KIND');
  return `exists (select 1 from dna_consent_grants g where g.profile_id = ${alias}.id and g.kind = '${kind}' and g.withdrawn_at is null)`;
}

// Активные согласия набора (для проверки при загрузке). client — транзакция или пул.
export async function activeGrantKinds(client, profileId) {
  const { rows } = await client.query(
    'select kind from dna_consent_grants where profile_id = $1 and withdrawn_at is null',
    [profileId]
  );
  return rows.map((row) => row.kind);
}
