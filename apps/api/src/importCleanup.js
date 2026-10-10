// Уборка импорта GEDCOM 17.09.2026 в древе «Martens Family» — расчёт без базы.
//
// Решения владельца 10.10.2026 (замечание 7 и ответы 1–4):
//   - из импорта остаются Cornelius Martens 1764 и Johann Martens (отец
//     Heinrich Johann ~1787) со всеми потомками, их супруги, предки супругов
//     и братья и сёстры супругов; остальное из импорта убирается мягко
//     (`deleted_at`, можно вернуть);
//   - каждый человек, внесённый владельцем вручную, у которого в импорте есть
//     копия, остаётся своей записью с фото: к ней переходят связи копии,
//     копия убирается;
//   - Cornelius и Johann связываются как двоюродные через три новые карточки
//     без имени: общий дед и два отца.
// Всё, что не из импорта, не трогается.
//
// Функции чистые: на вход — люди и связи, на выход — списки идентификаторов.

/**
 * @typedef {{ id: string, number: number, inImport: boolean, given: string, surname: string, born: string | null }} CleanupPerson
 * @typedef {{ id: string, from: string, to: string, type: string }} CleanupLink
 */

/** Связи в словари обхода. Учитываются только родитель и супруг. */
function buildIndex(links) {
  const parents = new Map();
  const children = new Map();
  const spouses = new Map();
  const add = (map, key, value) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(value);
  };
  for (const link of links) {
    if (link.from === link.to) continue;
    const type = String(link.type).toLowerCase();
    if (type === 'parent') {
      add(parents, link.to, link.from);
      add(children, link.from, link.to);
    } else if (type === 'child') {
      add(parents, link.from, link.to);
      add(children, link.to, link.from);
    } else if (type === 'spouse') {
      add(spouses, link.from, link.to);
      add(spouses, link.to, link.from);
    }
  }
  const of = (map, id) => [...(map.get(id) ?? [])];
  return { parentsOf: (id) => of(parents, id), childrenOf: (id) => of(children, id), spousesOf: (id) => of(spouses, id) };
}

/** Все, до кого можно дойти шагами `step` от начальных, вместе с ними. */
function closure(starts, step) {
  const seen = new Set(starts);
  const queue = [...starts];
  while (queue.length > 0) {
    const id = queue.pop();
    for (const next of step(id)) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

/**
 * Кого из импорта оставить: потомки корней, их супруги, предки супругов из
 * других семей и братья и сёстры этих супругов (решение владельца, ответ 1).
 *
 * @param {string[]} rootIds Cornelius и Johann
 * @param {CleanupLink[]} links
 * @returns {Set<string>}
 */
export function keepSet(rootIds, links) {
  const index = buildIndex(links);
  const descendants = closure(rootIds, index.childrenOf);
  const keep = new Set(descendants);
  const outsideSpouses = new Set();
  for (const id of descendants) {
    for (const spouseId of index.spousesOf(id)) {
      keep.add(spouseId);
      if (!descendants.has(spouseId)) outsideSpouses.add(spouseId);
    }
  }
  for (const spouseId of outsideSpouses) {
    for (const ancestorId of closure([spouseId], index.parentsOf)) keep.add(ancestorId);
    for (const parentId of index.parentsOf(spouseId)) {
      for (const siblingId of index.childrenOf(parentId)) keep.add(siblingId);
    }
  }
  return keep;
}

/** Год из записи даты в любом виде: «12.05.1939», «12 MAY 1939», «ABT 1785». */
export function yearOf(date) {
  const match = String(date ?? '').match(/(\d{4})/);
  return match ? match[1] : null;
}

/** Ключ имени: первое личное имя и фамилия, без регистра. */
function nameKey(person) {
  const given = String(person.given ?? '').trim().split(/\s+/)[0] ?? '';
  return `${given.toLowerCase()}|${String(person.surname ?? '').trim().toLowerCase()}`;
}

/** Тот же ключ, но мягче: первые четыре буквы имени (Helena / Helene). */
function looseKey(person) {
  const [given, surname] = nameKey(person).split('|');
  return `${given.slice(0, 4)}|${surname}`;
}

/**
 * Пары «ручная запись ↔ её копия в импорте».
 *
 * Сначала — однозначные совпадения по имени и году рождения. Затем по связям:
 * у уже сопоставленной пары родственник ручной записи сопоставляется с
 * единственным родственником копии того же рода (родитель, ребёнок, супруг)
 * с тем же именем. Повторяется, пока находятся новые пары. Кто не нашёлся
 * или нашёлся неоднозначно — в отчёт, без слияния.
 *
 * @param {CleanupPerson[]} people
 * @param {CleanupLink[]} links
 * @param {Set<string>} keep кого из импорта оставляем — копии ищутся только среди них
 * @returns {{ pairs: Map<string, string>, unresolved: string[] }} ручная → копия
 */
export function matchPairs(people, links, keep) {
  const index = buildIndex(links);
  const byId = new Map(people.map((person) => [person.id, person]));
  const manual = people.filter((person) => !person.inImport);
  const candidates = people.filter((person) => person.inImport && keep.has(person.id));
  const pairs = new Map();
  const taken = new Set();

  for (const person of manual) {
    const year = yearOf(person.born);
    if (year === null) continue;
    const found = candidates.filter((c) => nameKey(c) === nameKey(person) && yearOf(c.born) === year);
    if (found.length === 1 && !taken.has(found[0].id)) {
      pairs.set(person.id, found[0].id);
      taken.add(found[0].id);
    }
  }

  const relativesOf = (id) => [
    ...index.parentsOf(id).map((other) => ['parent', other]),
    ...index.childrenOf(id).map((other) => ['child', other]),
    ...index.spousesOf(id).map((other) => ['spouse', other])
  ];
  for (let changed = true; changed; ) {
    changed = false;
    for (const [manualId, copyId] of [...pairs]) {
      for (const [kind, relativeId] of relativesOf(manualId)) {
        const relative = byId.get(relativeId);
        if (!relative || relative.inImport || pairs.has(relativeId)) continue;
        const found = relativesOf(copyId)
          .filter(([otherKind, otherId]) => otherKind === kind && !taken.has(otherId))
          .map(([, otherId]) => byId.get(otherId))
          .filter((other) => other && other.inImport && keep.has(other.id) && looseKey(other) === looseKey(relative));
        if (found.length === 1) {
          pairs.set(relativeId, found[0].id);
          taken.add(found[0].id);
          changed = true;
        }
      }
    }
  }

  const unresolved = manual.filter((person) => !pairs.has(person.id)).map((person) => person.id);
  return { pairs, unresolved };
}
