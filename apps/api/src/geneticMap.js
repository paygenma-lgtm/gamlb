// Генетическая карта рекомбинации HapMap Phase II, перенесённая на сборку GRCh37.
// Исходная карта — три миллиона строк; здесь она проредена до точек, между
// которыми карта сдвигается не более чем на 0.25 сМ, поэтому файл занимает
// четверть мегабайта, а положение сегмента остаётся точным.
//
// Нужна для того, чтобы переводить физические координаты (пары оснований)
// в генетические (сантиморганы). Рекомбинация распределена по геному крайне
// неравномерно, поэтому пересчёт по среднему даёт ошибку до двадцати процентов.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mapPath = path.resolve(here, '../data/genetic-map-grch37.json');

let cache = null;

export function loadGeneticMap() {
  if (cache !== null) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  } catch (err) {
    console.error('[dna] генетическая карта не загружена, используется средний пересчёт:', err.message);
    cache = false;
  }
  return cache;
}

/**
 * Положение в сантиморганах для точки хромосомы. Между узлами карты
 * значение берётся линейной интерполяцией, за пределами — крайнее значение.
 * Возвращает null, если карты нет: вызывающий код тогда падает на средний пересчёт.
 */
export function cmAtPosition(chromosome, position) {
  const map = loadGeneticMap();
  if (!map) return null;
  const points = map[String(chromosome)];
  if (!points || !points.length) return null;

  if (position <= points[0][0]) return points[0][1];
  if (position >= points[points.length - 1][0]) return points[points.length - 1][1];

  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] <= position) lo = mid; else hi = mid;
  }
  const [p0, c0] = points[lo];
  const [p1, c1] = points[hi];
  if (p1 === p0) return c0;
  return c0 + (c1 - c0) * ((position - p0) / (p1 - p0));
}

/** Генетическая длина участка хромосомы в сантиморганах. */
export function segmentCm(chromosome, startPosition, endPosition) {
  const a = cmAtPosition(chromosome, startPosition);
  const b = cmAtPosition(chromosome, endPosition);
  if (a === null || b === null) return null;
  return Math.max(0, b - a);
}

export function isGeneticMapAvailable() {
  return loadGeneticMap() !== false;
}
