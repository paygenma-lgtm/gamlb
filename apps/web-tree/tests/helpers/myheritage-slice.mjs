// Конвертер среза MyHeritage (ответ get-tree-layout.php, docs/myheritage/layouts/*.json)
// в людей и связи нашего экрана древа — чтобы прогнать нашу раскладку на тех же
// персонах и сравнить с их координатами (план по древу, этап 1).
//
// Ответ MyHeritage: personCards[] — карточки с прямоугольником r {t,b,l,r} в их
// единицах (карточка 220×102), familyConnectors[] — семьи: h муж, w жена,
// c дети по порядку рождения, s статус («Married»/«Divorced»), l отрезки линий.
// Подробно — docs/myheritage/myheritage-architecture.md, раздел 1.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Ширина и высота карточки MyHeritage в единицах их раскладки. */
export const MH_CARD = Object.freeze({ width: 220, height: 102 });

/** Шаг рядов поколений у MyHeritage (102 карточка + 86 зазор). */
export const MH_ROW_STEP = 188;

/** Зазоры MyHeritage в единицах их раскладки (docs/myheritage/myheritage-layout-algorithm.md). */
export const MH_GAPS = Object.freeze({ spouse: 34, sibling: 57, family: 57 });

/** Все срезы из каталога: имя файла без расширения и разобранный JSON. */
export function loadSlices(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => ({ name: name.replace(/\.json$/, ''), slice: JSON.parse(readFileSync(join(dir, name), 'utf8')) }));
}

function sexOf(code) {
  if (code === 'M') return 'male';
  if (code === 'F') return 'female';
  return 'unknown';
}

/**
 * Карточка MyHeritage → наш Person. Раскладке важны год рождения, имя и
 * идентификатор (ключ сортировки `personSortKey`) да год смерти (порядок браков).
 *
 * `fullName` намеренно не настоящее имя, а идентификатор: ключ сортировки
 * сравнивается через `localeCompare`, а он зависит от локали машины — в `ru`
 * кириллица стоит раньше латиницы, в `en` наоборот. С настоящими именами
 * («Евгений Денисов» рядом с «Natalia Martens») один и тот же срез давал бы
 * разный порядок на ПК владельца и на CI, и снимок не сходился бы. Цифры
 * идентификатора сравниваются одинаково в любой локали.
 */
function personOf(card, treeId) {
  const id = String(card.id);
  const person = {
    id,
    number: Number(id.replace(/\D/g, '')) || 0,
    treeId,
    givenName: card.fn ?? '',
    surname: card.ln ?? '',
    fullName: id,
    sex: sexOf(card.g),
    livingStatus: card.a === 1 ? 'living' : card.d || card.dy || card.dd ? 'deceased' : 'unknown',
    privacyStatus: 'private',
    avatar: { offsetX: 50, offsetY: 50, scale: 100 },
    createdAt: '2026-10-10'
  };
  if (card.by) person.birthDate = String(card.by);
  if (card.dy) person.deathDate = String(card.dy);
  return person;
}

/**
 * Срез → люди, связи, корень и справочник их координат.
 *
 * Связи: `spouse` между мужем и женой каждой семьи (со статусом MyHeritage),
 * `parent` от каждого из родителей к каждому ребёнку. Дети, которых нет среди
 * карточек (обрезаны сервером), пропускаются. Порядок детей у MyHeritage — по
 * рождению; у нас он выводится из года рождения, поэтому отдельно не передаётся.
 */
export function sliceToTree(slice, treeId = 'myheritage') {
  const cards = new Map();
  slice.personCards.forEach((card) => {
    if (card.addme != null || card.gh != null) return;
    cards.set(String(card.id), card);
  });

  const people = [...cards.values()].map((card) => personOf(card, treeId));
  const relationships = [];
  let counter = 0;
  const link = (from, to, type, extra = {}) => {
    counter += 1;
    relationships.push({ id: `r${counter}`, treeId, fromPersonId: from, toPersonId: to, type, createdAt: '2026-10-10', ...extra });
  };

  const families = [];
  slice.familyConnectors.forEach((family) => {
    const husband = family.h != null ? String(family.h) : null;
    const wife = family.w != null ? String(family.w) : null;
    const parents = [husband, wife].filter((id) => id !== null && cards.has(id));
    const children = (family.c ?? []).map(String).filter((id) => cards.has(id));
    if (parents.length === 2) {
      link(parents[0], parents[1], 'spouse', family.s ? { status: String(family.s) } : {});
    }
    children.forEach((childId) => parents.forEach((parentId) => link(parentId, childId, 'parent')));
    families.push({ id: String(family.ID), husband, wife, children, status: family.s ?? null });
  });

  const rows = [...new Set([...cards.values()].map((card) => card.r.t))].sort((a, b) => a - b);
  const rowOf = new Map(rows.map((top, index) => [top, index]));
  const layout = new Map(
    [...cards.values()].map((card) => [
      String(card.id),
      { row: rowOf.get(card.r.t), left: card.r.l, right: card.r.r, top: card.r.t, bottom: card.r.b, pruned: card.p === 1 }
    ])
  );

  return { rootId: String(slice.rootIndividualID), people, relationships, families, layout, rows: rows.length };
}
