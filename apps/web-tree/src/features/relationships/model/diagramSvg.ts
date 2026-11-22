/**
 * SVG-разметка схемы «Отношения»: одна и та же строка идёт на экран, в печать
 * и в скачиваемую картинку, поэтому три места не расходятся.
 *
 * Всё, что приходит от людей (имена, годы, адреса фото), экранируется:
 * разметка вставляется на страницу как HTML, и сырое имя с `<` стало бы дырой.
 * Фото — только адреса миниатюр дерева (проверенный uuid, `documentThumbnailUrl`);
 * для скачивания и печати вызывающий подменяет их на data-URI через `resolveHref`.
 *
 * Чистые вычисления, без React.
 */

import { DIAGRAM } from './diagramLayout.ts';
import type { DiagramLayout, DiagramNode } from './diagramLayout.ts';

/** Что показать на карточке человека. */
export interface CardView {
  readonly name: string;
  /** Годы на карточке: «1966» (живой) или «1939 – 2024» (умерший); пусто — строки нет. */
  readonly years: string;
  /** Адрес миниатюры; нет — в кружке силуэт человечка (живой или умерший, роли не играет). */
  readonly avatarHref?: string;
  /** Скрытый сервером человек: фото не отдаётся, в кружке силуэт. */
  readonly masked: boolean;
  /** Кадрирование фото, проценты (как в базе). */
  readonly crop: { readonly offsetX: number; readonly offsetY: number; readonly scale: number };
}

export interface SvgOptions {
  /** Заголовок над схемой: для печати и файла; на экране заголовок — обычный текст страницы. */
  readonly title?: string;
  /** На экране широкая схема не сжимается до ширины окна (подписи стали бы нечитаемыми): остаётся прокрутка. */
  readonly keepSize?: boolean;
  /** Подмена адреса фото (data-URI для скачивания и печати). */
  readonly resolveHref?: (href: string) => string;
}

const FONT = "Inter, 'Segoe UI', Arial, sans-serif";
/**
 * Раскладка — по образцу MyHeritage, цвета — наши: тёмное поле, золотые стрелки пути и рамка выбранных,
 * тонкая серая скобка, карточки как в нашем дереве (белый 5 %, внутренняя рамка белый 12 %).
 */
const BG = '#10202e';
/** Фон страницы (`ink` в tailwind.config.js): на экране схема без своего поля, подпись на линии закрывается им. */
const PAGE_BG = '#0d2438';
const LINE = '#d9a441';
const JOIN = '#7d93a8';
const LABEL = '#cfe0ec';
const ACCENT = '#d9a441';
const TITLE = '#e8c778';
/** Наименьшая ширина картинки с заголовком: узкая цепочка иначе не вместит заголовок. */
const MIN_TITLED_WIDTH = 640;
const TITLE_HEIGHT = 56;
/** Знаков в строке имени: ширина карточки 120 минус поля, шрифт 12 px жирный. */
const NAME_CHARS = 14;
/** Фото: радиус, отступ сверху; имя: первая базовая линия и шаг строк (внутри карточки 120×96). */
const PHOTO_RADIUS = 18;
const PHOTO_TOP = 8;
const NAME_TOP = 60;
const NAME_LINE = 13;

/**
 * Годы на карточке: живому — год рождения, умершему — «рождение – смерть», смерть без рождения — «† год».
 * Год берётся из строки даты как есть («ABT 1971», «27.08.1911»): дата в Date не превращается. Скрытому — пусто.
 */
export function cardYears(birthDate: string | undefined, deathDate: string | undefined, masked: boolean): string {
  if (masked) return '';
  const born = birthDate?.match(/\d{4}/)?.[0] ?? '';
  const died = deathDate?.match(/\d{4}/)?.[0] ?? '';
  if (!died) return born;
  return born ? `${born} – ${died}` : `† ${died}`;
}

/** Экранирование для текста и значений атрибутов. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Имя в одну-две строки по границам слов; длинное — с многоточием. */
export function wrapName(name: string, max: number = NAME_CHARS): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= max) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  const clip = (line: string): string => (line.length > max ? `${line.slice(0, max - 1)}…` : line);
  if (lines.length <= 2) return lines.map(clip);
  return [clip(lines[0] as string), clip(`${lines.slice(1).join(' ')}`)];
}

function avatarMarkup(node: DiagramNode, card: CardView, index: number, opts: SvgOptions): string {
  const { cardWidth } = DIAGRAM;
  const r = PHOTO_RADIUS;
  const cx = node.x + cardWidth / 2;
  const cy = node.y + PHOTO_TOP + r;
  const clip = `<clipPath id="rc${index}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
  const ring = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" fill-opacity="0.1" stroke="${ACCENT}" stroke-opacity="0.4" stroke-width="1"/>`;
  if (card.avatarHref && !card.masked) {
    const href = opts.resolveHref ? opts.resolveHref(card.avatarHref) : card.avatarHref;
    const size = (2 * r * Math.min(Math.max(card.crop.scale, 100), 400)) / 100;
    const left = cx - r - ((size - 2 * r) * card.crop.offsetX) / 100;
    const top = cy - r - ((size - 2 * r) * card.crop.offsetY) / 100;
    return (
      `${clip}${ring}` +
      `<image href="${escapeXml(href)}" x="${left}" y="${top}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#rc${index})"/>`
    );
  }
  // Фото нет (или оно скрыто сервером): кружок с человечком, как на образце; плечи обрезаны по кругу.
  return (
    `${clip}${ring}` +
    `<g clip-path="url(#rc${index})" fill="#ffffff" fill-opacity="0.45"><circle cx="${cx}" cy="${cy - 6}" r="8"/><path d="M${cx - 17} ${cy + 24}c0-10 7-16 17-16s17 6 17 16z"/></g>`
  );
}

/** Карточка: фото по центру сверху, имя в одну-две строки и годы по центру. */
function cardMarkup(node: DiagramNode, card: CardView, index: number, opts: SvgOptions): string {
  const { cardWidth, cardHeight } = DIAGRAM;
  const endpoint = node.role === 'from' || node.role === 'to';
  const names = wrapName(card.name);
  const tx = node.x + cardWidth / 2;
  const first = node.y + NAME_TOP;
  const nameText = names
    .map(
      (line, i) =>
        `<text x="${tx}" y="${first + i * NAME_LINE}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="600" fill="#ffffff">${escapeXml(line)}</text>`
    )
    .join('');
  const yearsText = card.years
    ? `<text x="${tx}" y="${first + names.length * NAME_LINE + 4}" text-anchor="middle" font-family="${FONT}" font-size="11" fill="#ffffff" fill-opacity="0.6">${escapeXml(card.years)}</text>`
    : '';
  const text = nameText + yearsText;
  return (
    `<g data-person-card="${index}" role="button" tabindex="0" aria-label="${escapeXml(card.name)}" style="cursor:pointer">` +
    `<rect x="${node.x}" y="${node.y}" width="${cardWidth}" height="${cardHeight}" rx="8" fill="#ffffff" fill-opacity="0.05" stroke="${endpoint ? ACCENT : '#ffffff'}" stroke-opacity="${endpoint ? 1 : 0.12}" stroke-width="${endpoint ? 2 : 1}"/>` +
    avatarMarkup(node, card, index, opts) +
    text +
    `</g>`
  );
}

function arrowHead(x: number, y: number, dir: 'up' | 'down' | 'right'): string {
  if (dir === 'right') return `<polygon points="${x - 9},${y - 6} ${x - 9},${y + 6} ${x},${y}" fill="${LINE}"/>`;
  const base = dir === 'down' ? y - 9 : y + 9;
  return `<polygon points="${x - 6},${base} ${x + 6},${base} ${x},${y}" fill="${LINE}"/>`;
}

/** Подпись на стрелке. По центру линии она ложится на фон схемы и разрывает линию, как на MyHeritage. */
function linkLabel(link: DiagramLayout['links'][number], text: string, background: string): string {
  const safe = escapeXml(text);
  if (link.labelAnchor === 'start') {
    return `<text x="${link.labelX}" y="${link.labelY}" font-family="${FONT}" font-size="12" fill="${LABEL}">${safe}</text>`;
  }
  const boxWidth = Math.ceil(text.length * 7.2) + 12;
  const cover =
    link.arrow.dir === 'right'
      ? ''
      : `<rect x="${link.labelX - boxWidth / 2}" y="${link.labelY - 13}" width="${boxWidth}" height="18" fill="${background}"/>`;
  return `${cover}<text x="${link.labelX}" y="${link.labelY}" text-anchor="middle" font-family="${FONT}" font-size="12" fill="${LABEL}">${safe}</text>`;
}

/** Подпись между колонками в одну-две строки по центру. */
function peersLabel(x: number, y: number, text: string): string {
  const lines = wrapName(text, 16);
  const first = y - ((lines.length - 1) * 15) / 2 + 4;
  return lines
    .map(
      (line, i) =>
        `<text x="${x}" y="${first + i * 15}" text-anchor="middle" font-family="${FONT}" font-size="12" fill="${LABEL}">${escapeXml(line)}</text>`
    )
    .join('');
}

/** Разметка схемы целиком. `cardOf` вызывается для каждого узла раскладки. */
export function buildDiagramSvg(
  layout: DiagramLayout,
  cardOf: (personId: string) => CardView,
  labelOf: (key: string) => string,
  opts: SvgOptions = {},
  peersOf: (degree: number) => string = () => ''
): string {
  const titled = opts.title !== undefined;
  const width = titled ? Math.max(layout.width, MIN_TITLED_WIDTH) : layout.width;
  const dx = (width - layout.width) / 2;
  const dy = titled ? TITLE_HEIGHT : 0;
  const height = layout.height + dy;

  const joins = layout.joins
    .map((d) => `<path d="${d}" fill="none" stroke="${JOIN}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  const lines = layout.links
    .map(
      (link) =>
        `<path d="${link.d}" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
        arrowHead(link.arrow.x, link.arrow.y, link.arrow.dir)
    )
    .join('');
  // Подписи поверх всех линий: фон подписи не должен прятаться под соседней линией.
  const labels = layout.links.map((link) => linkLabel(link, labelOf(link.labelKey), titled ? BG : PAGE_BG)).join('');
  const peers = layout.peers.map((peer) => peersLabel(peer.x, peer.y, peersOf(peer.degree))).join('');
  const links = joins + lines + labels + peers;
  const couple = layout.couples
    .map((c) => `<path d="M${c.x1} ${c.y} H${c.x2}" stroke="${JOIN}" stroke-width="1.5" stroke-linecap="round"/>`)
    .join('');
  const cards = layout.nodes.map((node, i) => cardMarkup(node, cardOf(node.id), i, opts)).join('');

  const title = titled
    ? `<text x="${width / 2}" y="34" text-anchor="middle" font-family="${FONT}" font-size="17" font-weight="700" fill="${TITLE}">${escapeXml(clipTitle(opts.title as string))}</text>`
    : '';
  const label = escapeXml(opts.title ?? '');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"${label ? ` aria-label="${label}"` : ''} style="${opts.keepSize ? 'max-width:none' : 'max-width:100%'};height:auto;display:block;margin:0 auto">` +
    // Тёмное поле — только в файле и печати (там нет фона страницы); на экране схема лежит на фоне страницы.
    (titled ? `<rect width="${width}" height="${height}" rx="12" fill="${BG}"/>` : '') +
    title +
    `<g transform="translate(${dx} ${dy})">${couple}${links}${cards}</g>` +
    `</svg>`
  );
}

function clipTitle(title: string): string {
  return title.length > 78 ? `${title.slice(0, 77)}…` : title;
}

/** Размер картинки для скачивания: ширина и высота в пикселях схемы без масштаба. */
export function diagramSize(layout: DiagramLayout, titled: boolean): { width: number; height: number } {
  return {
    width: titled ? Math.max(layout.width, MIN_TITLED_WIDTH) : layout.width,
    height: layout.height + (titled ? TITLE_HEIGHT : 0)
  };
}

/**
 * Масштаб PNG: до 2×, но в пределах браузера — 16 384 пикселя по стороне и
 * около 268 млн пикселей по площади (берётся 90 %). Ниже 0,5 картинку не
 * делаем: нужен SVG. Возвращает null, если даже 0,5 не умещается.
 */
export function pngScale(width: number, height: number): number | null {
  const bySide = 16384 / Math.max(width, height);
  const byArea = Math.sqrt((0.9 * 268_435_456) / (width * height));
  const scale = Math.min(2, bySide, byArea);
  return scale >= 0.5 ? scale : null;
}
