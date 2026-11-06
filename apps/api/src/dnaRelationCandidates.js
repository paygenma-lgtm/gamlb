// Варианты родства по общим сМ: до трёх типов с вероятностью, плюс доля «другое».
// Таблица apps/api/data/relationship-probabilities.json собрана офлайн (ops/relationship-model): симуляция родословных
// (ped-sim, карта Бере 2017) → доля типа родства среди всех пар с такой же суммой сМ, с весом по числу родственников
// каждого типа. Это оценка модели, а не подтверждённый факт: у эндогамных групп (меннониты) она завышает близость родства.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relationKeyFromPath } from './treeTools.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const RELATION_TABLE_PATH = path.resolve(here, '../data/relationship-probabilities.json');
export const MAX_CANDIDATES = 3;
const MIN_PERMILLE = 10;   // вариант менее 1 % не показывается отдельно: он входит в «другое»

let cache;

export function loadRelationTable(file = RELATION_TABLE_PATH) {
  if (cache !== undefined && file === RELATION_TABLE_PATH) return cache;
  let table = null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(parsed.types) && Array.isArray(parsed.rows) && parsed.meta && Number.isFinite(parsed.meta.firstCm) && Number.isFinite(parsed.meta.binCm) && parsed.meta.binCm > 0) table = parsed;
  } catch (err) {
    console.error('[dna] таблица вероятностей родства не загружена:', err.message);
  }
  if (file === RELATION_TABLE_PATH) cache = table;
  return table;
}

// Идентификатор типа: «full-2-2», «half-1-2», «anc-0-3» (вид, колен до общего предка у каждого из двоих).
export function parseTypeId(id) {
  const m = /^(anc|full|half)-(\d+)-(\d+)$/.exec(String(id));
  return m ? { kind: m[1], u: Number(m[2]), d: Number(m[3]) } : null;
}

const pathKey = (up, down) => relationKeyFromPath(
  [...Array(up).fill('up'), ...Array(down).fill('down')],
  Array(up + down + 1).fill(null)
);

// Слова родства для типа: пара неупорядочена, поэтому даются оба направления («дядя или тётя» / «племянник или племянница»).
export function typeWordKeys(t) {
  if (t.kind === 'anc') return [pathKey(t.d, 0), pathKey(0, t.d)];
  if (t.u === t.d) return [pathKey(t.u, t.d)];
  return [pathKey(t.d, t.u), pathKey(t.u, t.d)];
}

// Целые проценты, сумма которых ровно 100 (метод наибольших остатков).
function roundPercents(permilles) {
  const exact = permilles.map(p => p / 10);
  const base = exact.map(Math.floor);
  let left = 100 - base.reduce((s, v) => s + v, 0);
  const order = exact.map((v, i) => [v - base[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; base[i]++; left--; }
  return base;
}

// totalCm — общие сМ пары по правилу сегментов проекта. Возвращает null, если таблицы нет, значение не число
// или ниже границы таблицы (minCm).
export function relationCandidates(totalCm, table = loadRelationTable()) {
  const cm = Number(totalCm);
  if (!table || !Number.isFinite(cm) || cm < table.meta.firstCm) return null;
  const rowIndex = Math.min(table.rows.length - 1, Math.floor((cm - table.meta.firstCm) / table.meta.binCm));
  const row = table.rows[rowIndex];
  if (!row || !row.length) return null;
  const shown = [];
  for (let i = 0; i < row.length && shown.length < MAX_CANDIDATES; i += 2) {
    if (!Number.isFinite(row[i + 1]) || row[i + 1] < MIN_PERMILLE) continue;
    const t = parseTypeId(table.types[row[i]]);
    if (t) shown.push({ id: table.types[row[i]], permille: row[i + 1], t });
  }
  if (!shown.length) return null;
  const sum = shown.reduce((s, c) => s + c.permille, 0);
  const rest = Math.max(0, 1000 - sum);
  const pct = roundPercents([...shown.map(c => c.permille), rest]);
  return {
    items: shown.map((c, i) => ({ id: c.id, kind: c.t.kind, half: c.t.kind === 'half', word_keys: typeWordKeys(c.t), percent: pct[i] })),
    other_percent: pct[shown.length],
    min_cm: table.meta.firstCm
  };
}
