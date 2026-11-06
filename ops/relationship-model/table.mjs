// Сборка таблицы «общие сМ → вероятности типов родства» из гистограмм симуляции.
// Вероятность типа r при x сМ = w_r · f_r(x) / Σ w · f, где f_r — доля образцов типа r в корзине x (после сглаживания),
// w_r — ожидаемое число родственников этого типа у одного человека (model.mjs, expectedCount).
import { relationshipTypes, expectedCount, BIN_CM } from './model.mjs';

export const DEFAULT_PARAMS = {
  childrenPerCouple: 2.5,                  // детей на пару, до взрослого возраста; метод Orogen/SegcM: 2,5
  otherPartnerChildrenPerAncestor: 0.2,    // допущение: детей предка от другого партнёра (определяет вес половинных типов); не проверялось
  smoothingFraction: 0.03,                 // ширина сглаживания как доля от значения сМ, не меньше одной корзины
  maxGenerationGap: 2,                     // допущение: живые пары с разницей поколений больше двух не учитываются (вес 0)
  minCm: 40,                               // ниже этого значения кандидаты не выдаются
  topPerBin: 6                             // сколько типов хранить в каждой корзине
};

// Плотность типа по корзинам: доля образцов, сглаженная ядром Гаусса с шириной, растущей вместе с сМ.
export function smoothDensity(bins, copies, fraction = DEFAULT_PARAMS.smoothingFraction) {
  const n = bins.length;
  const raw = bins.map(c => c / copies);
  const out = new Array(n).fill(0);
  for (let b = 0; b < n; b++) {
    const sigma = Math.min(30, Math.max(1, fraction * b));
    const half = Math.ceil(3 * sigma);
    let sum = 0, weight = 0;
    for (let k = Math.max(0, b - half); k <= Math.min(n - 1, b + half); k++) {
      const z = (k - b) / sigma;
      const w = Math.exp(-0.5 * z * z);
      sum += w * raw[k];
      weight += w;
    }
    out[b] = weight ? sum / weight : 0;
  }
  return out;
}

// hist: { [typeId]: { copies, bins:number[] } } (порции уже сложены). Возвращает компактную таблицу для сервера.
export function buildTable(hist, params = DEFAULT_PARAMS, meta = {}) {
  const p = { ...DEFAULT_PARAMS, ...params };
  if (!(Number.isFinite(p.childrenPerCouple) && p.childrenPerCouple > 1)) throw new Error('childrenPerCouple должно быть числом больше 1');
  if (!(Number.isFinite(p.otherPartnerChildrenPerAncestor) && p.otherPartnerChildrenPerAncestor >= 0)) throw new Error('otherPartnerChildrenPerAncestor должно быть числом не меньше 0');
  const types = relationshipTypes().filter(t => hist[t.id]);
  if (!types.length) throw new Error('нет данных симуляции');
  const dens = types.map(t => smoothDensity(hist[t.id].bins, hist[t.id].copies, p.smoothingFraction));
  const weights = types.map(t => expectedCount(t, p));
  const nBins = hist[types[0].id].bins.length;
  const firstBin = Math.ceil(p.minCm / BIN_CM);
  const rows = [];
  for (let b = firstBin; b < nBins; b++) {
    const scored = types.map((t, i) => [i, weights[i] * dens[i][b]]).filter(([, v]) => v > 0);
    const total = scored.reduce((s, [, v]) => s + v, 0);
    if (!(total > 0)) { rows.push([]); continue; }
    scored.sort((a, b2) => b2[1] - a[1]);
    const flat = [];
    for (const [i, v] of scored.slice(0, p.topPerBin)) {
      const permille = Math.round((v / total) * 1000);
      if (permille > 0) flat.push(i, permille);
    }
    rows.push(flat);
  }
  return {
    meta: { ...meta, params: p, binCm: BIN_CM, firstCm: firstBin * BIN_CM },
    types: types.map(t => t.id),
    rows
  };
}

// Сложить порции одного типа.
export function sumChunks(chunks) {
  const bins = new Array(chunks[0].bins.length).fill(0);
  let copies = 0, sumCm = 0, segments = 0;
  for (const c of chunks) { copies += c.copies; sumCm += c.sumCm; segments += c.segments; for (let i = 0; i < bins.length; i++) bins[i] += c.bins[i]; }
  return { copies, bins, sumCm, segments };
}
