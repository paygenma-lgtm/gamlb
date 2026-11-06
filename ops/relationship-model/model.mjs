// Модель вероятностей родства по общим сМ: типы родства, описания родословных для ped-sim,
// ожидаемое число родственников каждого типа и разбор выходного файла .seg.
// Чистые функции без обращения к диску и сети; запуск расчёта — simulate.mjs, сборка таблицы — build-table.mjs.
// Метод описан в README.md этой папки. Сам ped-sim (GPL-3.0) в проект не входит: в продукт идёт только готовая таблица.

export const MAX_DEPTH = 8;          // глубже восьми колен от общего предка типы не считаются
export const MIN_SEGMENT_CM = 7;     // как в D92 (apps/api/src/dnaMatcher.js, MIN_SEGMENT_CM)
// Карта симуляции (Бере 2017, пол усреднён) короче карты проекта (HapMap II, apps/api/data/genetic-map-grch37.json):
// сумма по автосомам 3346,3 сМ против 3545,8 сМ (замер 06.11.2026 по первой и последней точке каждой хромосомы).
// Чтобы сМ симуляции были в тех же единицах, что у сравнения наборов в проекте, длины сегментов умножаются на это
// отношение до отсечения 7 сМ. Родитель–ребёнок у владельца: 3535 сМ — то есть единицы HapMap.
export const MAP_LENGTH_RATIO = 3545.8 / 3346.3;
export const BIN_CM = 1;             // ширина корзины общих сМ
export const MAX_BIN_CM = 3800;      // длина карты Бере около 3500 сМ; выше корзин нет

// Тип родства: kind 'anc' — прямая линия (u = 0, d колен), 'full' — общие оба предка (пара), 'half' — один общий предок.
// u и d — число колен от общего предка до каждого из двоих, u <= d. Пара неупорядочена: «дядя или племянник» — один тип.
export function relationshipTypes(maxDepth = MAX_DEPTH) {
  const out = [];
  for (let d = 1; d <= maxDepth; d++) out.push({ kind: 'anc', u: 0, d });
  for (const kind of ['full', 'half']) {
    for (let u = 1; u <= maxDepth; u++) for (let d = u; d <= maxDepth; d++) out.push({ kind, u, d });
  }
  return out.map((t, i) => ({ ...t, id: typeId(t), name: pedName(i) }));
}

export const typeId = t => `${t.kind}-${t.u}-${t.d}`;
// Имя родословной в def-файле: только буквы, чтобы номер копии отделялся однозначно («Taa12»).
export const pedName = i => 'T' + String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));

// Описание родословной (def-файл ped-sim). Две ветви от общего предка (пара или один человек), печатаются двое.
export function defText(t, copies) {
  const lines = [`def ${t.name} ${copies} ${t.d + 1}`];
  if (t.kind === 'anc') {
    // предок печатается в поколении 1, потомок — в поколении d + 1; одна ветвь
    lines.push('1 1');
    if (t.d >= 3) lines.push('2 0 1');
    lines.push(`${t.d + 1} 1 1`);
    return lines.join('\n') + '\n';
  }
  const half = t.kind === 'half' ? ' 1:1 2:1' : '';
  if (t.u === t.d) {
    if (t.d === 1) lines.push(`2 1 2${half}`);
    else {
      if (half) lines.push(`2 0 2${half}`);
      lines.push(`${t.d + 1} 1`);
    }
  } else {
    // ветвь 2 печатается в поколении u + 1 и дальше не продолжается; потомок ветви 1 — в поколении d + 1
    if (t.u === 1) lines.push(`2 1 2${half} 1n`);
    else {
      if (half) lines.push(`2 0 2${half}`);
      lines.push(`${t.u + 1} 1 2 1n`);
    }
    if (t.u + 2 <= t.d) lines.push(`${t.u + 2} 0 1`);
    lines.push(`${t.d + 1} 1 1`);
  }
  return lines.join('\n') + '\n';
}

// Какая пара нужна из всех пар в .seg: идентификаторы вида «Taa12_g3-b2-i1».
const ID = /^([A-Za-z_]+)(\d+)_g(\d+)-b(\d+)-([is])(\d+)$/;
export function parseSampleId(id) {
  const m = ID.exec(id);
  return m ? { name: m[1], copy: Number(m[2]), gen: Number(m[3]), branch: Number(m[4]), role: m[5], num: Number(m[6]) } : null;
}
// Идентификаторы двух членов целевой пары; для anc: предок g1-b1-i1 и потомок g{d+1}-b1-i1.
export function targetPair(t, copy) {
  const id = (gen, b) => `${t.name}${copy}_g${gen}-b${b}-i1`;
  if (t.kind === 'anc') return [id(1, 1), id(t.d + 1, 1)];
  if (t.u === t.d) return [id(t.d + 1, 1), id(t.d + 1, 2)];
  return [id(t.u + 1, 2), id(t.d + 1, 1)];
}

// Сумма сМ пары по правилу сегментов проекта: сегменты IBD1, IBD2 и соседние участки одной хромосомы объединяются
// (участок, где общий хотя бы один аллель, считается один раз, как в dnaMatcher.js), затем отбрасываются короче 7 сМ.
// segs: [{chr, start, end}] в сантиморганах. Возвращает {totalCm, count, largestCm}.
export function pairTotal(segs, minCm = MIN_SEGMENT_CM) {
  const byChr = new Map();
  for (const s of segs) { if (!byChr.has(s.chr)) byChr.set(s.chr, []); byChr.get(s.chr).push(s); }
  let totalCm = 0, count = 0, largestCm = 0;
  for (const list of byChr.values()) {
    list.sort((a, b) => a.start - b.start || a.end - b.end);
    let cur = null;
    const flush = () => { if (cur) { const len = cur.end - cur.start; if (len >= minCm) { totalCm += len; count++; if (len > largestCm) largestCm = len; } } };
    for (const s of list) {
      if (cur && s.start <= cur.end + 1e-9) cur.end = Math.max(cur.end, s.end);
      else { flush(); cur = { start: s.start, end: s.end }; }
    }
    flush();
  }
  return { totalCm, count, largestCm };
}

export function binOf(totalCm) { return Math.min(MAX_BIN_CM / BIN_CM, Math.floor(totalCm / BIN_CM)); }

// Ожидаемое число родственников каждого типа у одного человека. c — детей на пару, m — детей предка от другого партнёра.
// Для неравных u < d учитываются оба направления (человек глубже или мельче): дядя и племянник — один тип.
export function expectedCount(t, params) {
  const c = params.childrenPerCouple;
  const m = params.otherPartnerChildrenPerAncestor;
  // Оба человека живы и сдают тест: разница поколений между ними не больше maxGenerationGap (прапрадед и пра-пра-внук вместе не живут).
  if (t.d - t.u > (params.maxGenerationGap ?? 2)) return 0;
  if (t.kind === 'anc') return Math.pow(2, t.d) + Math.pow(c, t.d);
  const side = (u, d) => (t.kind === 'full'
    ? Math.pow(2, u - 1) * (c - 1) * Math.pow(c, d - 1)
    : Math.pow(2, u) * m * Math.pow(c, d - 1));
  return t.u === t.d ? side(t.u, t.d) : side(t.u, t.d) + side(t.d, t.u);
}
