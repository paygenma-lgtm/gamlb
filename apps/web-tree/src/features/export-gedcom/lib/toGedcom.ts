import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';

/**
 * Формирование файла GEDCOM 5.5.1 из людей и связей дерева.
 *
 * Формат строчный и позиционный: «уровень тег значение», перевод строки — CRLF.
 * Записи ссылаются друг на друга указателями вида `@I1@` (человек) и `@F1@` (семья),
 * поэтому сначала раздаются указатели, а потом печатаются записи.
 *
 * Семья в GEDCOM — это не «пара», а узел, объединяющий супругов и их общих детей.
 * У нас же в базе плоские связи, поэтому семьи собираются двумя проходами:
 * сначала по супружеским парам, затем по наборам родителей каждого ребёнка
 * (ребёнок с одним известным родителем тоже даёт семью, но с одним супругом).
 */

/**
 * Переводы строк и управляющие символы ломают построчный формат GEDCOM —
 * вырезаем их. Дополнительно убираем DEL (\u007F) и схлопываем пробелы,
 * чтобы вырезанный символ не оставлял двойной пробел в значении.
 */
function sanitizeGedcomText(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Имя в GEDCOM: личное имя, фамилия между косыми чертами. */
function gedcomName(person: Person): string {
  const given = sanitizeGedcomText(person.givenName);
  const surname = sanitizeGedcomText(person.surname);
  return `${given} /${surname}/`.trim();
}

interface FamilyRecord {
  husbandId?: string;
  wifeId?: string;
  /** Родители без определённого пола — попадают сюда, чтобы не потеряться. */
  otherParentIds: string[];
  childIds: string[];
  marriageDate?: string;
  marriagePlace?: string;
}

/** Ключ семьи — отсортированный набор идентификаторов родителей. */
function familyKey(parentIds: string[]): string {
  return [...parentIds].sort().join('|');
}

/**
 * Собирает семьи из плоского списка связей.
 * @returns семьи в порядке появления; порядок влияет только на номера указателей.
 */
export function buildFamilies(people: Person[], relationships: Relationship[]): FamilyRecord[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const families = new Map<string, FamilyRecord>();

  const ensure = (parentIds: string[]): FamilyRecord => {
    const key = familyKey(parentIds);
    const existing = families.get(key);
    if (existing) return existing;
    const record: FamilyRecord = { otherParentIds: [], childIds: [] };
    parentIds.forEach((id) => {
      const sex = byId.get(id)?.sex;
      if (sex === 'male' && !record.husbandId) record.husbandId = id;
      else if (sex === 'female' && !record.wifeId) record.wifeId = id;
      else record.otherParentIds.push(id);
    });
    families.set(key, record);
    return record;
  };

  // 1. Супружеские пары — семья существует даже без детей.
  relationships
    .filter((r) => r.type === 'spouse' && byId.has(r.fromPersonId) && byId.has(r.toPersonId))
    .forEach((r) => {
      const record = ensure([r.fromPersonId, r.toPersonId]);
      if (r.marriageDate) record.marriageDate = r.marriageDate;
      if (r.marriagePlace) record.marriagePlace = r.marriagePlace;
    });

  // 2. Родители каждого ребёнка.
  const parentsByChild = new Map<string, string[]>();
  relationships
    .filter((r) => r.type === 'parent' && byId.has(r.fromPersonId) && byId.has(r.toPersonId))
    .forEach((r) => {
      const list = parentsByChild.get(r.toPersonId);
      if (list) list.push(r.fromPersonId);
      else parentsByChild.set(r.toPersonId, [r.fromPersonId]);
    });

  parentsByChild.forEach((parentIds, childId) => {
    const record = ensure(parentIds);
    if (!record.childIds.includes(childId)) record.childIds.push(childId);
  });

  return [...families.values()];
}

/**
 * Печатает дерево в текст GEDCOM.
 * @param people все люди дерева
 * @param relationships все связи дерева
 * @param treeName название дерева, попадает в заголовок файла
 */
export function toGedcom(people: Person[], relationships: Relationship[], treeName = 'GAMLB'): string {
  const lines: string[] = [];
  const personPointer = new Map<string, string>();
  people.forEach((person, index) => personPointer.set(person.id, `@I${index + 1}@`));

  const families = buildFamilies(people, relationships);
  const familyPointer = families.map((_, index) => `@F${index + 1}@`);

  // Заголовок.
  lines.push('0 HEAD');
  lines.push('1 SOUR GAMLB');
  lines.push(`2 NAME ${sanitizeGedcomText(treeName)}`);
  lines.push('1 GEDC');
  lines.push('2 VERS 5.5.1');
  lines.push('2 FORM LINEAGE-LINKED');
  lines.push('1 CHAR UTF-8');

  // Люди.
  people.forEach((person) => {
    const pointer = personPointer.get(person.id);
    if (!pointer) return;
    lines.push(`0 ${pointer} INDI`);
    lines.push(`1 NAME ${gedcomName(person)}`);
    if (person.surname) lines.push(`2 SURN ${sanitizeGedcomText(person.surname)}`);
    if (person.sex === 'male') lines.push('1 SEX M');
    else if (person.sex === 'female') lines.push('1 SEX F');

    if (person.birthDate || person.birthPlace) {
      lines.push('1 BIRT');
      if (person.birthDate) lines.push(`2 DATE ${sanitizeGedcomText(person.birthDate)}`);
      if (person.birthPlace) lines.push(`2 PLAC ${sanitizeGedcomText(person.birthPlace)}`);
    }
    if (person.deathDate || person.deathPlace) {
      lines.push('1 DEAT');
      if (person.deathDate) lines.push(`2 DATE ${sanitizeGedcomText(person.deathDate)}`);
      if (person.deathPlace) lines.push(`2 PLAC ${sanitizeGedcomText(person.deathPlace)}`);
    }

    // Обратные ссылки: в какой семье человек супруг, а в какой ребёнок.
    families.forEach((family, index) => {
      const pointerF = familyPointer[index];
      if (!pointerF) return;
      const isSpouse =
        family.husbandId === person.id ||
        family.wifeId === person.id ||
        family.otherParentIds.includes(person.id);
      if (isSpouse) lines.push(`1 FAMS ${pointerF}`);
      if (family.childIds.includes(person.id)) lines.push(`1 FAMC ${pointerF}`);
    });
  });

  // Семьи.
  families.forEach((family, index) => {
    const pointer = familyPointer[index];
    if (!pointer) return;
    lines.push(`0 ${pointer} FAM`);
    const husband = family.husbandId ? personPointer.get(family.husbandId) : undefined;
    const wife = family.wifeId ? personPointer.get(family.wifeId) : undefined;
    if (husband) lines.push(`1 HUSB ${husband}`);
    if (wife) lines.push(`1 WIFE ${wife}`);
    family.otherParentIds.forEach((id) => {
      const p = personPointer.get(id);
      // Пол неизвестен: без него GEDCOM не различает HUSB и WIFE, пишем как HUSB —
      // это принятая практика импортёров, теряется только пометка пола.
      if (p) lines.push(`1 HUSB ${p}`);
    });
    family.childIds.forEach((id) => {
      const p = personPointer.get(id);
      if (p) lines.push(`1 CHIL ${p}`);
    });
    if (family.marriageDate || family.marriagePlace) {
      lines.push('1 MARR');
      if (family.marriageDate) lines.push(`2 DATE ${sanitizeGedcomText(family.marriageDate)}`);
      if (family.marriagePlace) lines.push(`2 PLAC ${sanitizeGedcomText(family.marriagePlace)}`);
    }
  });

  lines.push('0 TRLR');
  return lines.join('\r\n') + '\r\n';
}

/** Скачивание готового текста файлом; Blob освобождается сразу после клика. */
export function downloadGedcom(content: string, fileName = 'gamlb-tree.ged'): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
