/**
 * Вырез слоя линий по карточкам (замечание владельца 11.10.2026): линия перед
 * любой карточкой обрезается всегда — будь то кольцо между супругами, два-три
 * брака или любая смена карточки. Карточка полупрозрачная, и линия, идущая под
 * ней, просвечивала. Слой линий вырезается по прямоугольникам карточек, поэтому
 * правило общее: линия кончается у края карточки, а за ней продолжается.
 *
 * Прямоугольник круглой карточки — только фото: линия брака подходит именно к
 * его краю, а подпись под ним линию не режет.
 */

/** Идентификатор выреза: на него ссылается `clip-path` слоя линий в `index.css`. */
export const CARD_CLIP_ID = 'tree-card-clip';

export interface CardRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface PlacedNode {
  readonly type?: string | undefined;
  readonly position: { readonly x: number; readonly y: number };
}

/**
 * Прямоугольники карточек людей; кольца браков и прочие узлы не вырезаются.
 * `roundAvatar` — диаметр фото у круглого шаблона (иначе `null`).
 */
export function cardRectsOf(
  nodes: readonly PlacedNode[],
  metrics: { readonly width: number; readonly height: number },
  roundAvatar: number | null
): CardRect[] {
  const rects: CardRect[] = [];
  for (const node of nodes) {
    if (node.type !== 'person') continue;
    rects.push(
      roundAvatar !== null
        ? {
            x: node.position.x + (metrics.width - roundAvatar) / 2,
            y: node.position.y,
            width: roundAvatar,
            height: roundAvatar
          }
        : { x: node.position.x, y: node.position.y, width: metrics.width, height: metrics.height }
    );
  }
  return rects;
}

const FAR = 1_000_000;

/** Контур выреза: большой внешний прямоугольник и дыра на каждую карточку (правило evenodd). */
export function clipPathData(rects: readonly CardRect[]): string {
  const holes = rects.map((r) => `M ${r.x} ${r.y} h ${r.width} v ${r.height} h ${-r.width} Z`);
  return [`M ${-FAR} ${-FAR} H ${FAR} V ${FAR} H ${-FAR} Z`, ...holes].join(' ');
}
