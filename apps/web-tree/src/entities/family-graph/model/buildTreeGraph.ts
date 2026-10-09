/**
 * Маппер: «сырые» люди и связи → граф с узлами-союзами.
 *
 * Чистая функция: зависит только от аргументов, ничего не мутирует, не
 * обращается к времени и случайным числам. Повторный вызов на тех же данных
 * даёт тот же граф — включая порядок партнёров, детей и рёбер.
 *
 * Порядок шагов важен и закреплён комментариями: союзы из браков создаются
 * раньше союзов из родительства, иначе пара с записью о браке и общими детьми
 * получила бы два разных союза.
 */

import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import type {
  EdgeId,
  GraphAnomaly,
  MarriageInfo,
  PersonId,
  PersonNode,
  RelationshipEdge,
  TreeGraph,
  UnionId,
  UnionNode,
  UnionOrigin
} from './types';
import { asPersonId, asUnionId } from './types';

/** Больше двух родителей — почти всегда ошибка данных; граф это переживает. */
const MAX_PARENTS = 2;

/** Черновик союза: собирается по частям, замораживается в конце. */
interface UnionDraft {
  id: UnionId;
  partners: string[];
  children: string[];
  origin: UnionOrigin;
  marriage: MarriageInfo | null;
}

/**
 * Ключ союза — отсортированный набор партнёров. Отсюда всё остальное:
 * один и тот же набор всегда даёт один союз, а порядок входных данных
 * ни на что не влияет.
 */
export function unionKeyOf(partnerIds: readonly string[]): string {
  return [...partnerIds].sort().join('+');
}

/** Идентификатор союза выводится из ключа, а не из счётчика. */
function unionIdOf(key: string): UnionId {
  return asUnionId(`union:${key}`);
}

function edgeIdOf(kind: 'partner' | 'child', source: string, target: string): EdgeId {
  return `${kind}:${source}->${target}` as EdgeId;
}

/** Запись о браке в том виде, в каком её хранит связь `spouse`. */
function marriageOf(relationship: Relationship): MarriageInfo {
  return {
    date: relationship.marriageDate ?? null,
    place: relationship.marriagePlace ?? null,
    status: relationship.status ?? null
  };
}

function promote(origin: UnionOrigin, added: 'marriage' | 'coparent'): UnionOrigin {
  if (origin === 'marriage+coparent') return origin;
  if (origin === added) return origin;
  return 'marriage+coparent';
}

/**
 * Год из записанной даты: последнее четырёхзначное число («12.05.1939»,
 * «25 AUG 1939», «1939»). null — года в записи нет.
 */
function yearOf(date: string | null | undefined): number | null {
  if (!date) return null;
  const years = date.match(/\d{4}/g);
  const last = years?.[years.length - 1];
  return last === undefined ? null : Number(last);
}

/**
 * Строит граф древа.
 *
 * @param people люди выборки; связи на тех, кого здесь нет, отбрасываются
 * @param relationships плоская таблица связей: parent, spouse, sibling
 */
export function buildTreeGraph(
  people: readonly Person[],
  relationships: readonly Relationship[]
): TreeGraph {
  const known = new Set(people.map((person) => person.id));
  const anomalies: GraphAnomaly[] = [];

  // ── Шаг 1. Индексация связей ────────────────────────────────────────────
  // `sibling` в структуре графа не участвует: это производная связь, а не
  // самостоятельное ребро. Ссылки на людей вне выборки и связи персоны
  // на саму себя отбрасываются здесь один раз, чтобы дальше о них не думать.
  const parentsOf = new Map<string, string[]>();
  const marriagePairs: Array<{ partners: string[]; marriage: MarriageInfo }> = [];

  people.forEach((person) => parentsOf.set(person.id, []));

  [...relationships]
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((relationship) => {
      const { fromPersonId, toPersonId, type } = relationship;
      if (!known.has(fromPersonId) || !known.has(toPersonId)) return;

      if (fromPersonId === toPersonId) {
        if (type === 'parent') anomalies.push({ type: 'self-parent', personId: asPersonId(fromPersonId) });
        return;
      }

      if (type === 'parent') {
        const list = parentsOf.get(toPersonId);
        if (list && !list.includes(fromPersonId)) list.push(fromPersonId);
        return;
      }

      if (type === 'spouse') {
        marriagePairs.push({ partners: [fromPersonId, toPersonId], marriage: marriageOf(relationship) });
      }
    });

  const drafts = new Map<string, UnionDraft>();

  function draftFor(partnerIds: readonly string[]): UnionDraft {
    const key = unionKeyOf(partnerIds);
    const existing = drafts.get(key);
    if (existing) return existing;
    const created: UnionDraft = {
      id: unionIdOf(key),
      partners: [...partnerIds].sort(),
      children: [],
      origin: 'coparent',
      marriage: null
    };
    drafts.set(key, created);
    return created;
  }

  // ── Шаг 2. Союзы из браков ──────────────────────────────────────────────
  // Бездетная пара тоже получает союз: супруги должны стоять рядом и быть
  // видимыми, даже когда детей в дереве нет.
  marriagePairs.forEach(({ partners, marriage }) => {
    const draft = draftFor(partners);
    draft.origin = draft.marriage === null && draft.children.length === 0 ? 'marriage' : promote(draft.origin, 'marriage');
    if (draft.marriage === null) draft.marriage = marriage;
  });

  // ── Шаг 3. Союзы из родительства ────────────────────────────────────────
  // Ребёнок приписывается к союзу своего набора родителей. Если такой союз
  // уже создан браком — ребёнок попадает в него, и союз становится
  // «брак + общие дети». Дети от разных браков расходятся по разным союзам
  // сами собой: у них разные наборы родителей, значит разные ключи.
  const childrenSorted = [...people].sort((left, right) => left.id.localeCompare(right.id));
  childrenSorted.forEach((child) => {
    const parents = [...(parentsOf.get(child.id) ?? [])].sort();
    if (parents.length === 0) return;

    if (parents.length > MAX_PARENTS) {
      anomalies.push({
        type: 'parent-count-exceeded',
        personId: asPersonId(child.id),
        parents: parents.map(asPersonId)
      });
    }

    // Муж и жена — родители (решение владельца 03.10, №12). Если записан
    // только один родитель, вторым на схеме становится его супруг: при одном
    // браке — он, при нескольких — брак, заключённый не позже рождения
    // ребёнка (самый поздний из таких). Без дат угадывать не беремся: союз
    // остаётся неполным. Данные не меняются — это только раскладка картинки.
    if (parents.length === 1) {
      const parentId = parents[0] as string;
      const spouses = marriagePairs
        .filter((pair) => pair.partners.includes(parentId))
        .map((pair) => ({
          spouseId: pair.partners.find((id) => id !== parentId) as string,
          year: yearOf(pair.marriage.date)
        }));
      let chosen: string | undefined;
      if (spouses.length === 1) chosen = spouses[0]?.spouseId;
      else if (spouses.length > 1) {
        const born = yearOf(child.birthDate);
        if (born !== null && spouses.every((spouse) => spouse.year !== null)) {
          chosen = spouses
            .filter((spouse) => (spouse.year as number) <= born)
            .sort((left, right) => (right.year as number) - (left.year as number))[0]?.spouseId;
        }
      }
      if (chosen !== undefined && chosen !== child.id) parents.push(chosen);
      parents.sort();
    }

    // Шаг 4. Неполная семья: союз создаётся всё равно, с одним партнёром.
    // Однородность важнее экономии узлов — иначе у раскладки появляются два
    // правила вместо одного, а карточка ребёнка прыгает в тот момент, когда
    // в дерево вносят второго родителя.
    const draft = draftFor(parents);
    draft.origin = promote(draft.origin, 'coparent');
    if (!draft.children.includes(child.id)) draft.children.push(child.id);
  });

  // ── Шаг 5. Замораживание союзов ─────────────────────────────────────────
  // Порядок браков (решение владельца 09.10): по году свадьбы; если года нет —
  // по году рождения старшего общего ребёнка; бездетный брак без даты —
  // последним. У Johann Johann Martens дат нет, а дети есть: Swetlana (1985),
  // Natalia (2003), Irina (детей нет). Прежний брак — любой, кроме последнего
  // у одного из супругов: к нему линия пунктиром.
  // Бездетный брак без даты встаёт по году смерти первого умершего из
  // супругов: брак кончился этой смертью, значит, он раньше брака, дети
  // которого родились позже (решение владельца 09.10, вариант «а»: Anna H.
  // Martens — Abram Kroeker умер около 1917, первый ребёнок от Gerhard
  // Reimer — 1919). Оба живы — брак последним, как Irina у Johann Johann.
  const birthYear = new Map(people.map((person) => [person.id, yearOf(person.birthDate)]));
  const deathYear = new Map(people.map((person) => [person.id, yearOf(person.deathDate)]));
  const orderKeyOf = (draft: UnionDraft): string => {
    const married = yearOf(draft.marriage?.date);
    const childYears = draft.children
      .map((childId) => birthYear.get(childId) ?? null)
      .filter((year): year is number => year !== null);
    const deaths = draft.partners
      .map((partnerId) => deathYear.get(partnerId) ?? null)
      .filter((year): year is number => year !== null);
    const firstChild = childYears.length > 0 ? Math.min(...childYears) : null;
    const ended = draft.children.length === 0 && deaths.length > 0 ? Math.min(...deaths) : null;
    const pad = (year: number | null): string => String(year ?? 9999).padStart(4, '0');
    return `${pad(married)}|${pad(firstChild ?? ended)}|${unionKeyOf(draft.partners)}`;
  };

  const formerMarriageKeys = new Set<string>();
  const marriagesByPerson = new Map<string, UnionDraft[]>();
  marriagePairs.forEach(({ partners }) => {
    const draft = drafts.get(unionKeyOf(partners));
    if (!draft) return;
    partners.forEach((personId) => {
      const list = marriagesByPerson.get(personId) ?? [];
      if (!list.includes(draft)) list.push(draft);
      marriagesByPerson.set(personId, list);
    });
  });
  marriagesByPerson.forEach((list) => {
    [...list]
      .sort((left, right) => orderKeyOf(left).localeCompare(orderKeyOf(right)))
      .slice(0, -1)
      .forEach((draft) => formerMarriageKeys.add(unionKeyOf(draft.partners)));
  });

  const unions = new Map<UnionId, UnionNode>();
  const unionsByPartner = new Map<string, UnionId[]>();
  const originUnionOf = new Map<string, UnionId>();

  [...drafts.values()]
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((draft) => {
      const children = [...draft.children].sort();
      unions.set(draft.id, {
        kind: 'union',
        id: draft.id,
        partners: draft.partners.map(asPersonId),
        children: children.map(asPersonId),
        origin: draft.origin,
        marriage: draft.marriage,
        isSingleParent: draft.partners.length === 1,
        isFormerMarriage: formerMarriageKeys.has(unionKeyOf(draft.partners)),
        orderKey: orderKeyOf(draft)
      });

      draft.partners.forEach((partnerId) => {
        const list = unionsByPartner.get(partnerId);
        if (list) list.push(draft.id);
        else unionsByPartner.set(partnerId, [draft.id]);
      });

      children.forEach((childId) => originUnionOf.set(childId, draft.id));
    });

  // ── Шаг 6. Узлы-персоны ─────────────────────────────────────────────────
  const persons = new Map<PersonId, PersonNode>();
  people.forEach((person) => {
    persons.set(asPersonId(person.id), {
      kind: 'person',
      id: asPersonId(person.id),
      person,
      unionsAsPartner: unionsByPartner.get(person.id) ?? [],
      originUnion: originUnionOf.get(person.id) ?? null
    });
  });

  // ── Шаг 7. Рёбра ────────────────────────────────────────────────────────
  // Идентификатор выводится из концов, а не из счётчика: React Flow
  // сопоставляет элементы по ключам, и устойчивый ключ означает, что при
  // догрузке данных холст не перерисовывается целиком.
  const edges: RelationshipEdge[] = [];
  [...unions.values()].forEach((union) => {
    union.partners.forEach((partnerId) => {
      edges.push({
        id: edgeIdOf('partner', partnerId, union.id),
        kind: 'partner',
        source: partnerId,
        target: union.id,
        isBackEdge: false
      });
    });
    union.children.forEach((childId) => {
      edges.push({
        id: edgeIdOf('child', union.id, childId),
        kind: 'child',
        source: union.id,
        target: childId,
        isBackEdge: false
      });
    });
  });

  // ── Шаг 8. Циклы ────────────────────────────────────────────────────────
  const backEdges = findBackEdges(unions, originUnionOf, unionsByPartner);
  const withBackEdges = edges.map((edge) =>
    backEdges.has(edge.id) ? { ...edge, isBackEdge: true } : edge
  );
  backEdges.forEach((edgeId) => anomalies.push({ type: 'cycle-broken', edgeId }));

  // ── Шаг 9. Браки между родственниками ───────────────────────────────────
  // Это не цикл: направленный граф остаётся ациклическим, ломается только
  // предположение «партнёры одного уровня». Помечаем, чтобы раскладка взяла
  // больший из уровней партнёров, а не разводила их по разным слоям.
  const ancestorsCache = new Map<string, Set<string>>();
  [...unions.values()].forEach((union) => {
    if (union.partners.length < 2) return;
    const sets = union.partners.map((partnerId) =>
      ancestorsOf(partnerId, originUnionOf, unions, ancestorsCache)
    );
    if (intersects(sets)) anomalies.push({ type: 'pedigree-collapse', unionId: union.id });
  });

  return {
    persons,
    unions,
    edges: withBackEdges.sort((left, right) => left.id.localeCompare(right.id)),
    anomalies: anomalies.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
  };
}

/**
 * Ищет рёбра, замыкающие цикл: человек оказался собственным предком.
 * Обход в глубину по направлению «союз → ребёнок → его союзы».
 * Помечается ребро «союз → ребёнок», потому что именно оно вносит родство.
 */
function findBackEdges(
  unions: ReadonlyMap<UnionId, UnionNode>,
  originUnionOf: ReadonlyMap<string, UnionId>,
  unionsByPartner: ReadonlyMap<string, UnionId[]>
): Set<EdgeId> {
  const result = new Set<EdgeId>();
  const state = new Map<string, 'visiting' | 'done'>();

  function visitUnion(unionId: UnionId): void {
    if (state.get(unionId) === 'done') return;
    state.set(unionId, 'visiting');

    const union = unions.get(unionId);
    if (union) {
      union.children.forEach((childId) => {
        (unionsByPartner.get(childId) ?? []).forEach((nextUnionId) => {
          if (state.get(nextUnionId) === 'visiting') {
            result.add(edgeIdOf('child', unionId, childId));
            return;
          }
          visitUnion(nextUnionId);
        });
      });
    }

    state.set(unionId, 'done');
  }

  // Обход начинается с союзов, партнёры которых ни от кого не происходят:
  // так порядок обхода не зависит от порядка ключей в словаре.
  const roots = [...unions.values()]
    .filter((union) => union.partners.every((partnerId) => !originUnionOf.has(partnerId)))
    .map((union) => union.id)
    .sort((left, right) => left.localeCompare(right));

  roots.forEach(visitUnion);
  // Замкнутые компоненты без корня всё равно должны быть обойдены.
  [...unions.keys()].sort((left, right) => left.localeCompare(right)).forEach(visitUnion);

  return result;
}

/** Все предки человека; результат кешируется на время построения графа. */
function ancestorsOf(
  personId: string,
  originUnionOf: ReadonlyMap<string, UnionId>,
  unions: ReadonlyMap<UnionId, UnionNode>,
  cache: Map<string, Set<string>>
): Set<string> {
  const cached = cache.get(personId);
  if (cached) return cached;

  const result = new Set<string>();
  cache.set(personId, result);

  const stack: string[] = [personId];
  const seen = new Set<string>([personId]);

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) break;
    const unionId = originUnionOf.get(current);
    if (unionId === undefined) continue;
    const union = unions.get(unionId);
    if (!union) continue;
    union.partners.forEach((parentId) => {
      if (seen.has(parentId)) return;
      seen.add(parentId);
      result.add(parentId);
      stack.push(parentId);
    });
  }

  return result;
}

/** Есть ли общий элемент хотя бы у двух множеств. */
function intersects(sets: readonly Set<string>[]): boolean {
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = i + 1; j < sets.length; j += 1) {
      const left = sets[i];
      const right = sets[j];
      if (!left || !right) continue;
      for (const value of left) {
        if (right.has(value)) return true;
      }
    }
  }
  return false;
}
