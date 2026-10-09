/**
 * Промежуточное представление древа: люди, союзы и рёбра между ними.
 *
 * Ключевое правило: родитель никогда не соединяется с ребёнком напрямую.
 * Между ними всегда стоит узел-союз. При нескольких браках дети каждого
 * брака висят на своём союзе, поэтому линии не смешиваются, а сводные
 * братья расходятся сами собой, без отдельной обработки.
 *
 * Узел-союз виртуальный: в базе его нет, он выводится из связей. Для
 * раскладки это полноценная вершина — уровни считаются по союзам, отчего
 * супруги получают общий уровень автоматически, а дети встают ровно
 * на уровень ниже своего союза.
 */

import type { Person } from '@/entities/person/model/types';

/** Идентификаторы разведены по типам: союз нельзя перепутать с персоной. */
export type PersonId = string & { readonly __brand: 'PersonId' };
export type UnionId = string & { readonly __brand: 'UnionId' };
export type EdgeId = string & { readonly __brand: 'EdgeId' };

export function asPersonId(value: string): PersonId {
  return value as PersonId;
}

export function asUnionId(value: string): UnionId {
  return value as UnionId;
}

/** Узел-персона. Данные домена не дублируются — хранится ссылка. */
export interface PersonNode {
  readonly kind: 'person';
  readonly id: PersonId;
  readonly person: Person;
  /** Союзы, где человек выступает партнёром: брак, совместное родительство. */
  readonly unionsAsPartner: readonly UnionId[];
  /** Союз, из которого человек происходит. null — родителей в дереве нет. */
  readonly originUnion: UnionId | null;
}

/** Чем подтверждён союз: записью о браке, общими детьми или и тем и другим. */
export type UnionOrigin = 'marriage' | 'coparent' | 'marriage+coparent';

/** Сведения о браке, если запись о нём есть. */
export interface MarriageInfo {
  readonly date: string | null;
  readonly place: string | null;
  readonly status: string | null;
}

export interface UnionNode {
  readonly kind: 'union';
  readonly id: UnionId;
  /** Партнёры в устойчивом порядке: от порядка входных данных союз не зависит. */
  readonly partners: readonly PersonId[];
  readonly children: readonly PersonId[];
  readonly origin: UnionOrigin;
  readonly marriage: MarriageInfo | null;
  /** Партнёр один: родитель-одиночка либо второй родитель не внесён в дерево. */
  readonly isSingleParent: boolean;
  /**
   * Прежний брак: у одного из супругов есть брак позже этого. Линия к такому
   * кольцу — пунктиром, к последнему браку — сплошная (решение владельца
   * 09.10, образец MyHeritage; до 09.10 пунктир шёл ко второму и третьему).
   */
  readonly isFormerMarriage: boolean;
  /**
   * Ключ порядка браков: год свадьбы, без него — год рождения старшего
   * общего ребёнка, бездетный брак — последним, затем ключ союза. Строки
   * сравниваются как есть: числа в ключе дополнены до четырёх знаков.
   */
  readonly orderKey: string;
}

export type GraphNode = PersonNode | UnionNode;

/** Ребро всегда касается союза: партнёр → союз, союз → ребёнок. */
export type EdgeKind = 'partner' | 'child';

export interface RelationshipEdge {
  readonly id: EdgeId;
  readonly kind: EdgeKind;
  /** Для 'partner' — идентификатор персоны, для 'child' — союза. */
  readonly source: string;
  /** Для 'partner' — идентификатор союза, для 'child' — персоны. */
  readonly target: string;
  /**
   * Ребро замыкает цикл: рисуется, но в расчёте уровней не участвует.
   * Иначе слои не сойдутся вовсе.
   */
  readonly isBackEdge: boolean;
}

/** Данные, которые граф пережил, но которые стоит показать человеку. */
export type GraphAnomaly =
  | { readonly type: 'self-parent'; readonly personId: PersonId }
  | { readonly type: 'cycle-broken'; readonly edgeId: EdgeId }
  | { readonly type: 'parent-count-exceeded'; readonly personId: PersonId; readonly parents: readonly PersonId[] }
  | { readonly type: 'pedigree-collapse'; readonly unionId: UnionId };

export interface TreeGraph {
  readonly persons: ReadonlyMap<PersonId, PersonNode>;
  readonly unions: ReadonlyMap<UnionId, UnionNode>;
  readonly edges: readonly RelationshipEdge[];
  readonly anomalies: readonly GraphAnomaly[];
}
