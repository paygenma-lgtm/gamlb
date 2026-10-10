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

/** Размер холста на экране. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Пределы масштаба холста — те же, что заданы React Flow в `TreeCanvas`.
 *
 * Самое крупное увеличение — как у MyHeritage (замечание владельца 10.10 со
 * снимками): у них предел 130 % от карточки 220 единиц = 286 px; наша
 * карточка с 10.10 тоже по их размеру — 154 px, поэтому 286 / 154 ≈ 1.86.
 * Раньше было 2 при карточке 228 px — она вырастала до 456 px.
 */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 1.86;

/**
 * Окно холста поменяло размер: дерево масштабируется вместе с ним.
 *
 * Замечание владельца 03.10 (№1, вариант А): при уменьшении страницы дерево
 * оставалось крупным и уходило за край. Теперь то, что было в середине экрана,
 * остаётся в середине, а масштаб меняется по меньшему из двух отношений —
 * ширины и высоты: сужение окна уменьшает дерево, а расширение только в
 * ширину не раздувает его за верхний и нижний край. Выбор
 * человека и приближение, выставленное вручную, сохраняются (в отличие от
 * повторного вписывания всего дерева).
 *
 * @returns новое окно или null, если старый размер нулевой (окно было
 *   свёрнуто) — тогда пересчитывать не от чего
 */
export function viewportOnResize(viewport: Viewport, before: Size, after: Size): Viewport | null {
  if (before.width <= 0 || before.height <= 0 || after.width <= 0 || after.height <= 0) return null;
  const centreX = (before.width / 2 - viewport.x) / viewport.zoom;
  const centreY = (before.height / 2 - viewport.y) / viewport.zoom;
  const ratio = Math.min(after.width / before.width, after.height / before.height);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, viewport.zoom * ratio));
  return {
    x: after.width / 2 - centreX * zoom,
    y: after.height / 2 - centreY * zoom,
    zoom
  };
}
