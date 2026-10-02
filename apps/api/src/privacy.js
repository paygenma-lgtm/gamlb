// Приватность персон.
//
// Два разных механизма, и путать их нельзя:
//
//   1. Фильтр видимости — попадает в SQL. Персона с privacy_status = 'private'
//      вообще не выдаётся тем, кто не владеет древом: её нет ни в списке, ни
//      в счётчике найденных. Иначе счётчик выдал бы сам факт существования
//      скрытой записи.
//
//   2. Маскирование — применяется к уже выбранным строкам. У живого человека
//      скрываются даты и места; остаются имя, пол и признак «жив». Владелец
//      древа видит своих живых родственников полностью — он их сам и вносил.

export const PRIVACY_PRIVATE = 'private';

// Подпись вместо имени человека, скрытого от чужих: «<Private> Фамилия», как
// у Ancestry (образец владельца 02.10). Фамилия остаётся — по ней видно
// ветвь, а имя, даты и места — нет.
export const PRIVATE_NAME_LABEL = '<Private>';

export function privateDisplayName(surname) {
  return [PRIVATE_NAME_LABEL, surname].filter(Boolean).join(' ');
}

// Скрыт ли человек из чужого дерева: живой или помечен владельцем как
// private. Поля — как в строке persons плюс дата смерти (death_date).
export function hiddenFromStrangers(row) {
  return row.privacy_status === PRIVACY_PRIVATE || isLiving(row);
}

// Кусок условия для where. Возвращает готовую строку с плейсхолдером,
// который подставляется вызывающим кодом — параметр булев, а не текст,
// поэтому подстановка имени колонки исключена.
export function visibilityCondition(alias, ownerParamIndex) {
  return '(' + alias + ".privacy_status <> '" + PRIVACY_PRIVATE + "' or $" +
    ownerParamIndex + '::boolean)';
}

export function isLiving(row) {
  if (row.living_status === 'deceased') return false;
  if (row.death_date) return false;
  return true;
}

// Возвращает копию персоны без чувствительных полей. Объект не мутируется:
// один и тот же ряд может попасть в несколько мест ответа.
export function maskPerson(person, isOwner) {
  if (isOwner || !person.living) return person;

  const masked = {
    id: person.id,
    sex: person.sex,
    givenName: person.givenName,
    surname: person.surname,
    patronymic: person.patronymic,
    maidenName: person.maidenName,
    living: true,
    privacyMasked: true,
    parentsCount: person.parentsCount,
    childrenCount: person.childrenCount
  };
  if (person.display) masked.display = person.display;
  if (person.avatarDocumentId) masked.avatarDocumentId = person.avatarDocumentId;
  return masked;
}

export function maskAll(persons, isOwner) {
  if (isOwner) return persons;
  return persons.map(p => maskPerson(p, isOwner));
}

// Выбор полей в духе ?fields= у Family Graph: клиент перечисляет, что ему
// нужно. Неизвестные имена игнорируются, id возвращается всегда.
export function pickFields(person, fields) {
  if (!fields || !fields.length) return person;
  const out = { id: person.id };
  fields.forEach(f => {
    if (f === 'id') return;
    if (Object.prototype.hasOwnProperty.call(person, f)) out[f] = person[f];
  });
  if (person.privacyMasked) out.privacyMasked = true;
  return out;
}

export function parseFields(raw) {
  if (!raw) return null;
  const list = String(raw).split(',').map(s => s.trim()).filter(Boolean);
  return list.length ? list : null;
}
