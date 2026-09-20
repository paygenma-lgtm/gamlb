/**
 * Опорная карточка не прыгает при пересчёте раскладки.
 *
 * Раскладка считается заново при каждой смене видимого набора: клик по
 * пилюле раскрывает другую линию, ползунок меняет глубину. Левый край
 * дерева при этом снова приводится к нулю, и все карточки смещаются на
 * разницу ширины. Окно же остаётся на месте, и дерево «прыгает то туда,
 * то сюда» (замечание владельца 20.09.2026).
 *
 * Решение: карточка, по которой кликнули (корень линии), а если её нет —
 * выделенная, а если и её нет — любая, что была видна и до, и после,
 * остаётся на экране там же. Для этого окно сдвигается на разницу её
 * координат, умноженную на масштаб.
 *
 * Функция чистая: координаты до и после, кандидаты в опору, текущее окно —
 * на выходе новое окно или null, если двигать нечего.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/**
 * @param before координаты карточек до пересчёта (по идентификатору)
 * @param after координаты после пересчёта
 * @param preferred кандидаты в опору по убыванию приоритета; null и
 *   отсутствующие в одном из наборов пропускаются
 * @param viewport текущее окно React Flow
 * @returns новое окно или null, если опоры нет или она не сдвинулась
 */
export function viewportKeepingAnchor(
  before: ReadonlyMap<string, Point>,
  after: ReadonlyMap<string, Point>,
  preferred: readonly (string | null | undefined)[],
  viewport: Viewport
): Viewport | null {
  if (before.size === 0 || after.size === 0) return null;

  let anchorId: string | undefined;
  for (const candidate of preferred) {
    if (candidate && before.has(candidate) && after.has(candidate)) {
      anchorId = candidate;
      break;
    }
  }
  if (anchorId === undefined) {
    for (const id of after.keys()) {
      if (before.has(id)) {
        anchorId = id;
        break;
      }
    }
  }
  if (anchorId === undefined) return null;

  const from = before.get(anchorId);
  const to = after.get(anchorId);
  if (!from || !to) return null;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;

  return {
    x: viewport.x - dx * viewport.zoom,
    y: viewport.y - dy * viewport.zoom,
    zoom: viewport.zoom
  };
}
