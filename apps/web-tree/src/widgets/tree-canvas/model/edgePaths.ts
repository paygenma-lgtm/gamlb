/**
 * Геометрия линий родословной: чистые функции, без React и React Flow.
 *
 * Вынесены из `ui/edges.tsx` 25.09.2026. Причина не в красоте раскладки
 * файлов: в том модуле есть JSX, и тест не мог импортировать геометрию
 * напрямую — он вырезал кусок текста и компилировал его на лету. Кусок
 * искался по строке с `\n`, а на Windows файл лежит с `\r\n`, поэтому поиск
 * не находил границу, в компиляцию попадал JSX и тест падал с ошибкой
 * разбора (находка 5.4.2 очереди). Здесь импортировать можно как есть.
 *
 * Стандартные рёбра React Flow скруглены по Безье либо строят обход по
 * своим правилам. Для генеалогии нужны прямые углы и предсказуемая точка
 * схождения: линии обоих супругов входят в кольцо союза ровно на его высоте,
 * без крюка вниз и обратно вверх. Повороты — как в виджете на главной
 * (`homeElbowPath` в `apps/web/index.html`).
 */

/**
 * Радиус скругления углов, как в виджете. На коротких отрезках ужимается,
 * чтобы дуги соседних поворотов не наехали друг на друга.
 */
export const CORNER = 12;

/**
 * Сдвиг меньше радиуса скругления считается погрешностью раскладки, а не
 * поворотом. Ребёнок стоит под кольцом со сдвигом в несколько пикселей, и
 * честный обход давал ступеньку на перекладине (замечание владельца 02.10
 * со снимком). На карточке шириной в сотни пикселей такой сдвиг точки входа
 * не виден, ступенька — видна.
 */
const ALIGN_TOLERANCE = CORNER;

/**
 * Координата, посаженная на пиксельную сетку.
 *
 * Куда садиться, решает чётность толщины. Линия шириной 2 px, проведённая
 * через целую координату, закрывает ровно два пикселя и выходит чёткой;
 * через половинную — задевает по половине с каждой стороны, и браузер
 * растушёвывает её в четыре бледные полосы. Для линии в один пиксель всё
 * наоборот, и потому в виджете стоит `Math.round(v) + 0.5`.
 *
 * Работает это только вместе с целым сдвигом холста и масштабом ровно 1 —
 * иначе умножение снова уводит координату между пикселями. За то и за
 * другое отвечает `TreeCanvas`.
 */
export function snap(value: number): number {
  return Math.round(value);
}

/** Точка ломаной. */
export type Point = readonly [number, number];

/** Короткая запись числа в пути: лишние знаки после запятой не нужны. */
function n(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Собирает ломаную со скруглёнными углами.
 *
 * Каждый внутренний угол заменяется дугой: отрезок укорачивается на радиус
 * с обеих сторон, а сам угол становится опорной точкой квадратичной кривой.
 * Радиус берётся не больше половины каждого из смежных отрезков — иначе на
 * близко стоящих карточках дуги перекрыли бы друг друга.
 *
 * Радиус задаётся либо одним числом на все углы, либо списком: по значению
 * на каждый внутренний угол, в порядке следования. Второе нужно там, где
 * один угол общий для нескольких линий и скруглять его нельзя.
 *
 * Функция чистая: одни и те же точки дают один и тот же путь.
 */
export function roundedPolyline(points: readonly Point[], radius: number | readonly number[]): string {
  const snapped: Point[] = points.map(([x, y]) => [snap(x), snap(y)] as const);

  const first = snapped[0];
  if (first === undefined) return '';
  if (snapped.length === 1) return `M ${n(first[0])} ${n(first[1])}`;

  const parts: string[] = [`M ${n(first[0])} ${n(first[1])}`];

  for (let i = 1; i < snapped.length - 1; i += 1) {
    const previous = snapped[i - 1];
    const corner = snapped[i];
    const next = snapped[i + 1];
    if (previous === undefined || corner === undefined || next === undefined) continue;

    const wanted = typeof radius === 'number' ? radius : (radius[i - 1] ?? 0);
    const inLength = Math.hypot(corner[0] - previous[0], corner[1] - previous[1]);
    const outLength = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
    const r = Math.min(wanted, inLength / 2, outLength / 2);

    // Слишком короткий отрезок скруглять нечем: остаётся прямой угол.
    if (r < 1 || inLength === 0 || outLength === 0) {
      parts.push(`L ${n(corner[0])} ${n(corner[1])}`);
      continue;
    }

    const startX = corner[0] + ((previous[0] - corner[0]) * r) / inLength;
    const startY = corner[1] + ((previous[1] - corner[1]) * r) / inLength;
    const endX = corner[0] + ((next[0] - corner[0]) * r) / outLength;
    const endY = corner[1] + ((next[1] - corner[1]) * r) / outLength;

    parts.push(`L ${n(startX)} ${n(startY)}`);
    parts.push(`Q ${n(corner[0])} ${n(corner[1])} ${n(endX)} ${n(endY)}`);
  }

  const last = snapped[snapped.length - 1];
  if (last !== undefined) parts.push(`L ${n(last[0])} ${n(last[1])}`);

  return parts.join(' ');
}

/**
 * Путь «союз → ребёнок»: вниз от кольца, по горизонтали до колонки ребёнка,
 * вниз в его верхний порт.
 *
 * **Верхний угол не скругляется.** Все дети одной пары рисуют свой путь
 * целиком и от одного и того же места под кольцом, поэтому этот угол общий
 * для всех. У ребёнка слева дуга загибается влево, у ребёнка справа — вправо,
 * и наложенные друг на друга они дают «галочку» под кольцом вместо прямого
 * стыка (замечание владельца 25.09 со снимком). Прямой угол здесь совпадает
 * у всех линий, и стык получается таким же, как в виджете на главной, где
 * перекладина к детям нарисована отдельной чертой.
 *
 * Нижний угол, поворот в колонку ребёнка, скругляется как обычно: он у
 * каждой линии свой.
 *
 * Нижний угол скругляется только у крайнего ребёнка (`outer`). Средний
 * отходит от перекладины прямым углом, буквой «Т»: его дуга ложилась на
 * прямую перекладину к следующим детям и давала наплыв. Так в образце
 * владельца от 02.10.
 *
 * Когда ребёнок стоит под кольцом — ровно или со сдвигом меньше
 * `ALIGN_TOLERANCE`, — горизонтали нет вовсе и путь получается прямой
 * вертикалью от кольца.
 */
export function childEdgePath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  outer = true
): string {
  if (Math.abs(targetX - sourceX) < ALIGN_TOLERANCE) {
    return roundedPolyline(
      [
        [sourceX, sourceY],
        [sourceX, targetY]
      ],
      0
    );
  }
  const middle = sourceY + (targetY - sourceY) / 2;
  return roundedPolyline(
    [
      [sourceX, sourceY],
      [sourceX, middle],
      [targetX, middle],
      [targetX, targetY]
    ],
    [0, outer ? CORNER : 0]
  );
}

/**
 * Путь «партнёр → союз».
 *
 * Кольцо союза стоит на высоте середины карточек, и линия выходит из боковой
 * стороны карточки — то есть с той же высоты. Поэтому обычно это просто
 * прямая горизонтальная черта, как в виджете на главной.
 *
 * Разная высота возможна только на испорченных данных (супруги оказались в
 * разных поколениях). Тогда рисуется ступенька через середину промежутка,
 * а не крюк вниз и обратно вверх.
 */
export function partnerEdgePath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number
): string {
  // Разница в несколько пикселей — погрешность раскладки, а не другое
  // поколение: черта идёт прямо на высоте кольца.
  const sameRow = Math.abs(sourceY - targetY) < ALIGN_TOLERANCE;
  if (sameRow) {
    return roundedPolyline(
      [
        [sourceX, targetY],
        [targetX, targetY]
      ],
      CORNER
    );
  }
  const middleX = (sourceX + targetX) / 2;
  return roundedPolyline(
    [
      [sourceX, sourceY],
      [middleX, sourceY],
      [middleX, targetY],
      [targetX, targetY]
    ],
    CORNER
  );
}
