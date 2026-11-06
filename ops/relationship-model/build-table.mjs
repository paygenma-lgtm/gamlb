// Сборка apps/api/data/relationship-probabilities.json из результатов simulate.mjs.
//   node ops/relationship-model/build-table.mjs --work <папка> [--out apps/api/data/relationship-probabilities.json] [--children 2.5] [--other 0.2] [--report отчёт.json]
// Печатает средние сМ и число образцов по типам (для сверки с опубликованными диапазонами).
import fs from 'node:fs';
import path from 'node:path';
import { buildTable, sumChunks } from './table.mjs';
import { relationshipTypes, MAP_LENGTH_RATIO, MIN_SEGMENT_CM } from './model.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
if (!args.work) { console.error('Нужен --work'); process.exit(1); }
const work = path.resolve(args.work);
const out = path.resolve(args.out || 'apps/api/data/relationship-probabilities.json');

const hist = {};
const report = [];
for (const t of relationshipTypes()) {
  const dir = path.join(work, 'hist', t.id);
  if (!fs.existsSync(dir)) continue;
  const chunks = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  if (!chunks.length) continue;
  hist[t.id] = sumChunks(chunks);
  const h = hist[t.id];
  const share40 = h.bins.slice(40).reduce((s, v) => s + v, 0) / h.copies;
  report.push({ id: t.id, copies: h.copies, meanCm: Math.round(h.sumCm / h.copies * 10) / 10, meanSegments: Math.round(h.segments / h.copies * 100) / 100, shareAtLeast40: Math.round(share40 * 10000) / 10000 });
}
if (!Object.keys(hist).length) { console.error('В папке нет результатов'); process.exit(1); }
const params = {};
if (args.children) params.childrenPerCouple = Number(args.children);
if (args.other) params.otherPartnerChildrenPerAncestor = Number(args.other);
if (args.min) params.minCm = Number(args.min);
const table = buildTable(hist, params, {
  version: 1,
  method: 'ped-sim 1.4.7 (Caballero et al. 2019), карта Bhérer et al. 2017, интерференция Campbell et al. 2015; вероятность = доля типа в корзине с весом по числу родственников',
  mapLengthRatio: MAP_LENGTH_RATIO,
  minSegmentCm: MIN_SEGMENT_CM,
  copiesPerType: Object.fromEntries(Object.entries(hist).map(([k, v]) => [k, v.copies]))
});
fs.writeFileSync(out, JSON.stringify(table));
console.table(report);
if (args.report) fs.writeFileSync(path.resolve(args.report), JSON.stringify(report, null, 1));
console.log(`записано ${out}: ${(fs.statSync(out).size / 1024).toFixed(0)} КБ, типов ${table.types.length}, строк ${table.rows.length}`);
