// Третий этап конвейера ДНК: сравнение двух нормализованных наборов генотипов.
//
// Ищутся длинные участки, на которых оба теста полуидентичны (имеют общий
// аллель в каждом маркере). Правило сегмента, версия 3, как оно описано на
// странице «Autosomal Matching» проекта MennoniteDNA:
//  - цепочка — подряд идущие общие маркеры без несовпадений, среди которых
//    не меньше 50 идентичных (оба аллеля совпали); полуидентичные внутри
//    цепочки допустимы, но в эти 50 не входят;
//  - сегмент — цепочки, между соседними из которых не больше одного
//    несовпадения; полоса короче 50 идентичных между двумя несовпадениями
//    сегмент разрывает;
//  - в сегменте не меньше 400 идентичных маркеров и не меньше 7 сМ;
//  - разрыв между общими маркерами больше 1 Мб и смена хромосомы сегмент
//    закрывают. Границы сегмента — первый и последний маркер его цепочек.
import { RECORD_SIZE, isHalfIdentical } from './dnaGenotypes.js';
import { segmentCm } from './geneticMap.js';

// Версия правила в dna_matches.algorithm_version: строки другой версии не
// показываются, пока очередь не пересчитает пару (dnaQueue.js, dna.js).
export const DNA_MATCH_ALGORITHM_VERSION = 3;
// 7 сМ — общепринятая нижняя граница, ниже неё доля ложных совпадений резко
// растёт. 50 и 400 идентичных маркеров отсекают разреженные участки чипа.
export const MIN_SEGMENT_CM = 7;
export const MIN_STITCH_IDENTICAL_SNPS = 50;
export const MIN_SEGMENT_IDENTICAL_SNPS = 400;
export const MAX_MISMATCHES_BETWEEN_STITCHES = 1;
// Средняя плотность рекомбинации по аутосомам: около 3545 сМ на 2875 мегабаз.
// Точная карта рекомбинации уточнит цифры по участкам, но средний масштаб
// должен быть верным — иначе родитель и ребёнок попадают в диапазон сиблингов.
export const CM_PER_MB = 1.233;

// Длина участка в сантиморганах. Основной путь — генетическая карта;
// средний пересчёт остаётся запасным, если карта почему-то не загрузилась.
export function positionToCm(spanBases) {
  return (spanBases / 1e6) * CM_PER_MB;
}

export function spanToCm(chromosome, startPosition, endPosition) {
  const byMap = segmentCm(chromosome, startPosition, endPosition);
  if (byMap !== null) return byMap;
  return positionToCm(endPosition - startPosition);
}

/**
 * Сравнивает два буфера нормализованных генотипов слиянием по (chr, position).
 * Возвращает { totalCm, segmentCount, largestSegmentCm, sharedSnps, coverage, segments };
 * snps сегмента — число идентичных маркеров в его цепочках.
 */
export const MAX_SEGMENT_GAP_BP = 1000000; // Conservative coverage heuristic, not a biological IBD boundary.
export function compareGenotypeStores(bufA, bufB) {
  if (bufA.length % RECORD_SIZE || bufB.length % RECORD_SIZE) throw new Error('INVALID_GENOTYPE_STORE');
  const countA = Math.floor(bufA.length / RECORD_SIZE);
  const countB = Math.floor(bufB.length / RECORD_SIZE);
  let i = 0, j = 0;
  let sharedSnps = 0;
  const segments = [];
  // Границы общих для двух тестов позиций по каждой хромосоме — база для покрытия.
  const spanByChr = {};

  let chr = 0;
  // Текущая чистая полоса: общие маркеры подряд без несовпадений.
  let stripeStart = 0, stripeEnd = 0, stripeMarkers = 0, stripeIdentical = 0;
  // Открытый сегмент и число несовпадений после его последней цепочки.
  let seg = null, mismatchesSince = 0;

  function closeSegment() {
    if (seg && seg.identical >= MIN_SEGMENT_IDENTICAL_SNPS) {
      const cm = spanToCm(seg.chromosome, seg.start, seg.end);
      if (cm >= MIN_SEGMENT_CM) {
        segments.push({ chromosome: seg.chromosome, startPosition: seg.start, endPosition: seg.end, snps: seg.identical, cm: Number(cm.toFixed(2)) });
      }
    }
    seg = null; mismatchesSince = 0;
  }

  // Полоса закончилась несовпадением, разрывом, сменой хромосомы или концом данных.
  function endStripe() {
    if (stripeMarkers > 0) {
      if (stripeIdentical >= MIN_STITCH_IDENTICAL_SNPS) {
        if (seg && mismatchesSince <= MAX_MISMATCHES_BETWEEN_STITCHES && stripeStart - seg.end <= MAX_SEGMENT_GAP_BP) {
          seg.end = stripeEnd; seg.identical += stripeIdentical;
        } else {
          closeSegment();
          seg = { chromosome: chr, start: stripeStart, end: stripeEnd, identical: stripeIdentical };
        }
        mismatchesSince = 0;
      } else if (seg) {
        // Короткая полоса между двумя несовпадениями — не цепочка, сегмент рвётся.
        mismatchesSince = MAX_MISMATCHES_BETWEEN_STITCHES + 1;
      }
    }
    stripeStart = 0; stripeEnd = 0; stripeMarkers = 0; stripeIdentical = 0;
  }

  while (i < countA && j < countB) {
    const offA = i * RECORD_SIZE;
    const offB = j * RECORD_SIZE;
    const chrA = bufA.readUInt8(offA), chrB = bufB.readUInt8(offB);
    if (chrA !== chrB) { if (chrA < chrB) i++; else j++; continue; }
    const posA = bufA.readUInt32LE(offA + 1), posB = bufB.readUInt32LE(offB + 1);
    if (posA !== posB) { if (posA < posB) i++; else j++; continue; }

    const codeA = bufA.readUInt8(offA + 5);
    const codeB = bufB.readUInt8(offB + 5);
    sharedSnps++;
    i++; j++;
    const span = spanByChr[chrA] || (spanByChr[chrA] = { min: posA, max: posA });
    if (posA < span.min) span.min = posA;
    if (posA > span.max) span.max = posA;

    // Переход на другую хромосому закрывает и полосу, и сегмент.
    if (chr !== chrA) { endStripe(); closeSegment(); chr = chrA; }

    if (isHalfIdentical(codeA, codeB)) {
      // Разрыв больше 1 Мб внутри полосы: ранее набранное остаётся, новая полоса начинается после разрыва.
      if (stripeMarkers > 0 && posA - stripeEnd > MAX_SEGMENT_GAP_BP) endStripe();
      if (stripeMarkers === 0) stripeStart = posA;
      stripeEnd = posA;
      stripeMarkers++;
      // Код 0 (нет вызова) до этой ветки не доходит: isHalfIdentical для него ложно.
      if (codeA === codeB) stripeIdentical++;
    } else {
      endStripe();
      if (seg) mismatchesSince++;
    }
  }
  endStripe();
  closeSegment();

  const totalCm = segments.reduce((sum, s) => sum + s.cm, 0);
  // Доля сравнённого генома, попавшая в общие сегменты. У родителя и ребёнка она
  // близка к единице (общий аллель в каждом маркере), у родных сиблингов около 0.75.
  const coveredCm = segments.reduce((sum, s) => sum + s.cm, 0);
  const spanCm = Object.entries(spanByChr)
    .reduce((sum, [chr, v]) => sum + spanToCm(Number(chr), v.min, v.max), 0);
  const coverage = spanCm > 0 ? coveredCm / spanCm : 0;
  const largestCm = segments.reduce((max, s) => Math.max(max, s.cm), 0);
  return {
    totalCm: Number(totalCm.toFixed(2)),
    segmentCount: segments.length,
    largestSegmentCm: Number(largestCm.toFixed(2)),
    sharedSnps,
    coverage: Number(coverage.toFixed(4)),
    segments
  };
}

// Диапазоны общих сантиморганов по данным Shared cM Project. Границы намеренно
// широкие: по одной цифре точную степень родства определить нельзя, поэтому
// подпись всегда описывает группу, а не конкретное родство.
const RELATIONSHIP_RANGES = [
  { min: 3300, key: 'dna-rel-parent-child' },
  { min: 2200, key: 'dna-rel-sibling' },
  { min: 1300, key: 'dna-rel-close' },
  { min: 575,  key: 'dna-rel-first-cousin' },
  { min: 200,  key: 'dna-rel-second-cousin' },
  { min: 90,   key: 'dna-rel-third-cousin' },
  { min: 30,   key: 'dna-rel-distant' },
  { min: 0,    key: 'dna-rel-remote' }
];

// Возвращается ключ перевода, а не готовая строка: интерфейс трёхъязычный.
// Покрытие разводит два случая, которые по одним сантиморганам почти совпадают:
// у родителя и ребёнка общий сегмент идёт по всему геному без разрывов,
// у родных сиблингов остаются целые несовпадающие участки.
export function estimateRelationshipKey(totalCm, coverage) {
  if (totalCm >= 2400 && coverage != null && coverage >= 0.95) return 'dna-rel-parent-child';
  if (totalCm >= 2400 && coverage != null && coverage < 0.95) return 'dna-rel-sibling';
  const hit = RELATIONSHIP_RANGES.find(r => totalCm >= r.min);
  return hit ? hit.key : 'dna-rel-remote';
}
