// Разовый расчёт: запускает ped-sim в Docker для каждого типа родства порциями, разбирает .seg и копит гистограммы
// «общие сМ → число образцов» в папке результатов. Прерванный запуск продолжается с того же места (готовые порции пропускаются).
//
//   node ops/relationship-model/simulate.mjs --work <папка> --image gamlb-pedsim [--reps 30000] [--chunk 5000] [--jobs 10] [--only full-2-2,half-1-2]
//
// В папке --work должны лежать refined_mf.simmap (карта Бере 2017, собранная по инструкции ped-sim) и interfere/nu_p_campbell.tsv.
// Результат: <work>/hist/<id>/<порция>.json. Внутри репозитория ничего не пишется; ped-sim в проект не входит.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { relationshipTypes, defText, parseSampleId, targetPair, pairTotal, binOf, MAX_BIN_CM, BIN_CM, MAP_LENGTH_RATIO } from './model.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const work = path.resolve(args.work || '');
const image = args.image || 'gamlb-pedsim';
const repsPerType = Number(args.reps || 30000);
const chunk = Number(args.chunk || 5000);
const jobs = Number(args.jobs || 10);
const only = args.only ? new Set(args.only.split(',')) : null;
if (!args.work || !fs.existsSync(path.join(work, 'refined_mf.simmap'))) { console.error('Нужен --work с файлом refined_mf.simmap'); process.exit(1); }

const types = relationshipTypes().filter(t => !only || only.has(t.id));
const repsFor = t => Number(args[`reps-${t.id}`] || (t.d >= 4 && t.kind !== 'anc' ? repsPerType * (Number(args.far || 1)) : repsPerType));

function runDocker(shell) {
  return new Promise((resolve, reject) => {
    const p = spawn('docker', ['run', '--rm', '-v', `${work}:/w`, '-v', `${work}/interfere:/i:ro`, image, 'sh', '-c', shell], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`docker rc=${code}: ${err.slice(-500)}`))));
  });
}

async function collect(segPath, t, copies) {
  const [a, b] = targetPair(t, 1).map(parseSampleId);
  const want = new Set([`${a.gen}-${a.branch}-${a.role}`, `${b.gen}-${b.branch}-${b.role}`]);
  const byCopy = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(segPath), crlfDelay: Infinity });
  for await (const line of rl) {
    const f = line.split('\t');
    if (f.length < 9) continue;
    const s1 = parseSampleId(f[0]), s2 = parseSampleId(f[1]);
    if (!s1 || !s2 || s1.copy !== s2.copy || s1.name !== t.name) continue;
    if (!want.has(`${s1.gen}-${s1.branch}-${s1.role}`) || !want.has(`${s2.gen}-${s2.branch}-${s2.role}`) || (s1.gen === s2.gen && s1.branch === s2.branch)) continue;
    if (!(s1.num === 1 && s2.num === 1 && s1.role === 'i' && s2.role === 'i')) continue;
    const list = byCopy.get(s1.copy) || [];
    if (!Number.isFinite(Number(f[6])) || !Number.isFinite(Number(f[7]))) continue;
    list.push({ chr: f[2], start: Number(f[6]) * MAP_LENGTH_RATIO, end: Number(f[7]) * MAP_LENGTH_RATIO });
    byCopy.set(s1.copy, list);
  }
  const bins = new Array(MAX_BIN_CM / BIN_CM + 1).fill(0);
  let sum = 0, segs = 0;
  for (let c = 1; c <= copies; c++) {
    const r = pairTotal(byCopy.get(c) || []);
    bins[binOf(r.totalCm)]++;
    sum += r.totalCm; segs += r.count;
  }
  return { id: t.id, copies, bins, sumCm: sum, segments: segs };
}

async function doChunk(t, index, copies) {
  const dir = path.join(work, 'hist', t.id);
  const done = path.join(dir, `${String(index).padStart(4, '0')}.json`);
  if (fs.existsSync(done)) return 'skip';
  fs.mkdirSync(dir, { recursive: true });
  const tag = `${t.name}_${index}`;
  fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
  const def = path.join(work, 'tmp', `${tag}.def`);
  fs.writeFileSync(def, defText(t, copies));
  const seed = 100000 + relationshipTypes().findIndex(x => x.id === t.id) * 1000 + index + 7;
  await runDocker(`cd /w && /opt/ped-sim/ped-sim -d tmp/${tag}.def -m refined_mf.simmap -o tmp/${tag} --intf /i/nu_p_campbell.tsv --seed ${seed} >/dev/null 2>&1; test -s tmp/${tag}.seg || test -e tmp/${tag}.log`);
  const segPath = path.join(work, 'tmp', `${tag}.seg`);
  // Типы с заведомо общими сегментами: пустой .seg значит сбой ped-sim, а не «ничего не общего».
  if (!fs.existsSync(segPath) && t.d - t.u <= 2 && t.d <= 4) throw new Error('ped-sim не создал .seg');
  const res = fs.existsSync(segPath) ? await collect(segPath, t, copies) : await collect(path.join(work, 'tmp', 'empty.seg'), t, copies);
  fs.writeFileSync(done, JSON.stringify({ ...res, seed }));
  for (const ext of ['.seg', '.log', '.def']) fs.rmSync(path.join(work, 'tmp', tag + ext), { force: true });
  return 'ok';
}

fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
fs.writeFileSync(path.join(work, 'tmp', 'empty.seg'), '');
const tasks = [];
for (const t of types) {
  const total = repsFor(t);
  for (let i = 0, left = total; left > 0; i++, left -= chunk) tasks.push({ t, index: i, copies: Math.min(chunk, left) });
}
console.log(`типов: ${types.length}, порций: ${tasks.length}, параллельно: ${jobs}`);
let next = 0, finished = 0, failed = 0;
const started = Date.now();
async function worker() {
  while (next < tasks.length) {
    const task = tasks[next++];
    try { await doChunk(task.t, task.index, task.copies); } catch (e) { failed++; console.error(`СБОЙ ${task.t.id}#${task.index}: ${e.message}`); }
    finished++;
    if (finished % 10 === 0 || finished === tasks.length) console.log(`${finished}/${tasks.length}, ${Math.round((Date.now() - started) / 1000)} с, сбоев ${failed}`);
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
if (failed) { console.error(`Сбоев: ${failed}. Запустите ту же команду ещё раз: готовые порции будут пропущены.`); process.exit(1); }
console.log('готово');
