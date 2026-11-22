/**
 * Родители «как на дереве» для экрана «Отношения».
 *
 * Холст дерева (`buildTreeGraph`) по решению владельца от 03.10 (№12) считает мужа и жену родителями:
 * если у ребёнка записан один родитель, вторым становится его супруг (один брак — он; несколько —
 * по дате брака; без дат не угадываем). Расчёт родства по сырым связям этого не знал и называл мать
 * «женой отца». Здесь к связям добавляются недостающие `parent` из союзов графа: только в памяти,
 * в базу ничего не пишется.
 *
 * Серверная копия правила — `inferSecondParents` в `apps/api/src/treeTools.js`.
 *
 * Чистые вычисления, без React и без алиасов: модуль импортирует тест на node.
 */

import type { Relationship } from '../../../entities/relationship/model/types.ts';

/** Союз графа дерева: партнёры и их дети (подмножество `UnionNode`). */
export interface TreeUnion {
  readonly partners: readonly string[];
  readonly children: readonly string[];
}

/** Достроенные связи сортируются после всех записанных: путь по записанным связям остаётся прежним. */
const DERIVED_CREATED_AT = '9999-12-31T23:59:59.999Z';

/**
 * Связи для расчёта родства: записанные и достроенные по союзам дерева.
 * Достраивается родитель, которого у ребёнка нет, но он партнёр союза, где стоит этот ребёнок.
 * Нечего достраивать — возвращается тот же массив.
 */
export function withTreeParents(
  relationships: readonly Relationship[],
  unions: Iterable<TreeUnion>,
  treeId: string
): readonly Relationship[] {
  const known = new Set<string>();
  for (const link of relationships) if (link.type === 'parent') known.add(`${link.fromPersonId}>${link.toPersonId}`);

  const added: Relationship[] = [];
  for (const union of unions) {
    if (union.partners.length < 2) continue;
    for (const childId of union.children) {
      for (const parentId of union.partners) {
        const key = `${parentId}>${childId}`;
        if (parentId === childId || known.has(key)) continue;
        known.add(key);
        added.push({
          id: `tree-parent:${key}`,
          treeId,
          fromPersonId: parentId,
          toPersonId: childId,
          type: 'parent',
          createdAt: DERIVED_CREATED_AT
        });
      }
    }
  }
  return added.length ? [...relationships, ...added] : relationships;
}
