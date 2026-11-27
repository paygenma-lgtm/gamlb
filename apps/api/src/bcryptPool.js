// Ограниченный пул worker_threads для bcryptjs (шаг 2б плана).
//
// Зачем. bcryptjs синхронный и чистый JS: hashSync/compareSync при cost 10-12 заняты
// десятки-сотни мс. В главном потоке это держит event loop занятым на это время —
// при параллельных входах запросы встают в очередь один за другим (замер шага 1:
// p95 входа 2,4 с при 10 параллельных, 12 с при 50). Вынос в worker_threads не ускоряет
// один вызов, но параллельные вызовы перестают ждать друг друга в одном потоке.
//
// Пул ограничен (не по воркеру на запрос): процесс не должен завести сотни потоков
// при всплеске входов. Размер — переменная окружения BCRYPT_POOL_SIZE, по умолчанию 4.
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const WORKER_FILE = fileURLToPath(new URL('./bcryptWorker.js', import.meta.url));

let workers = [];
let nextId = 0;
const pending = new Map();
const queue = [];
const idle = [];

function ensurePool(size) {
  if (workers.length > 0) return;
  for (let i = 0; i < size; i++) {
    const worker = new Worker(WORKER_FILE);
    // unref: простаивающий пул не должен держать процесс живым (иначе node --test
    // и обычное завершение сервера зависали бы, пока кто-то явно не завершит пул).
    worker.unref();
    attachHandlers(worker);
    workers.push(worker);
    idle.push(worker);
  }
}

// attachHandlers переиспользует ту же логику message/error для воркера, созданного
// взамен упавшего (без дублирования кода из ensurePool).
function attachHandlers(worker) {
  worker.on('message', ({ id, result, error }) => {
    const task = pending.get(id);
    pending.delete(id);
    idle.push(worker);
    if (task) { if (error) task.reject(new Error(error)); else task.resolve(result); }
    drainQueue();
  });
  worker.on('error', (error) => {
    for (const [id, task] of pending) {
      if (task.worker === worker) { pending.delete(id); task.reject(error); }
    }
    workers = workers.filter(w => w !== worker);
    const replacement = new Worker(WORKER_FILE);
    replacement.unref();
    attachHandlers(replacement);
    workers.push(replacement);
    idle.push(replacement);
    drainQueue();
  });
}

function drainQueue() {
  while (queue.length > 0 && idle.length > 0) {
    const worker = idle.shift();
    const task = queue.shift();
    pending.set(task.id, { resolve: task.resolve, reject: task.reject, worker });
    worker.postMessage({ id: task.id, op: task.op, password: task.password, hash: task.hash, cost: task.cost });
  }
}

function run(op, payload) {
  ensurePool(Number(process.env.BCRYPT_POOL_SIZE) || 4);
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    queue.push({ id, op, resolve, reject, ...payload });
    drainQueue();
  });
}

export function hashInWorker(password, cost) {
  return run('hash', { password, cost });
}

export function compareInWorker(password, hash) {
  return run('compare', { password, hash });
}

// Для тестов и корректного завершения процесса (иначе активные воркеры держат event loop).
export async function terminateBcryptPool() {
  await Promise.all(workers.map(w => w.terminate()));
  workers = [];
  idle.length = 0;
  queue.length = 0;
  pending.clear();
}
