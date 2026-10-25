// Третий этап конвейера ДНК: сравнение двух нормализованных наборов генотипов.
//
// Логика стандартная для генеалогических сервисов: ищутся длинные участки,
// на которых оба теста полуидентичны (имеют общий аллель в каждом маркере).
// Участок засчитывается, если он достаточно длинный и по числу маркеров,
// и по физической длине — так отсеиваются случайные короткие совпадения.
import { RECORD_SIZE, isHalfIdentical } from './dnaGenotypes.js';
import { segmentCm } from './geneticMap.js';

// Порог сегмента. 7 сМ — общепринятая нижняя граница, ниже неё доля ложных
// совпадений резко растёт. 700 маркеров отсекают разреженные участки чипа.
export const MIN_SEGMENT_CM = 7;
export const MIN_SEGMENT_SNPS = 700;
// Средняя плотность рекомбинации по аутосомам: около 3545 сМ на 2875 мегабаз.
// Точная карта рекомбинации уточнит цифры по участкам, но средний масштаб
// должен быть верным — иначе родитель и ребёнок попадают в диапазон сиблингов.
export const CM_PER_MB = 1.233;
// Одиночное несовпадение — обычная ошибка чтения чипа, сегмент из-за неё
// разрывать нельзя. Текущая эвристика допускает две ошибки суммарно внутри участка; третья закрывает его.
const MISMATCH_TOLERANCE = 2;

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
 * Возвращает { totalCm, segmentCount, sharedSnps, segments }.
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

  // Текущий незакрытый участок полуидентичности.
  let runChr = 0, runStart = 0, runEnd = 0, runSnps = 0, mismatches = 0;

  function closeRun() {
    if (runSnps >= MIN_SEGMENT_SNPS) {
      const cm = spanToCm(runChr, runStart, runEnd);
      if (cm >= MIN_SEGMENT_CM) {
        segments.push({ chromosome: runChr, startPosition: runStart, endPosition: runEnd, snps: runSnps, cm: Number(cm.toFixed(2)) });
      }
    }
    runChr = 0; runStart = 0; runEnd = 0; runSnps = 0; mismatches = 0;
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

    // Переход на другую хромосому закрывает участок в любом случае.
    if (runChr && (runChr !== chrA || posA - runEnd > MAX_SEGMENT_GAP_BP)) closeRun();

    if (isHalfIdentical(codeA, codeB)) {
      if (!runChr) { runChr = chrA; runStart = posA; runSnps = 0; mismatches = 0; }
      runEnd = posA;
      runSnps++;
    } else if (runChr) {
      mismatches++;
      if (mismatches > MISMATCH_TOLERANCE) closeRun();
    }
  }
  closeRun();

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
