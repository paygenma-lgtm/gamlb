// Воркер для bcryptjs. bcryptjs — чистый JS, синхронные вызовы (hash/compareSync)
// при cost 10-12 занимают десятки-сотни мс и блокируют единственный поток event loop
// Node; при параллельных входах это выстраивает запросы в очередь друг за другом
// (замер p95 входа на шаге 1: 2,4 с при 10 параллельных входах, 12 с при 50).
// Здесь — не новый пакет, а встроенный модуль worker_threads: сам bcryptjs выполняется
// в отдельном потоке, event loop API остаётся свободным для остальных запросов.
import { parentPort } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

parentPort.on('message', ({ id, op, password, hash, cost }) => {
  try {
    let result;
    if (op === 'hash') result = bcrypt.hashSync(password, cost);
    else if (op === 'compare') result = bcrypt.compareSync(password, hash);
    else throw new Error('unknown op: ' + op);
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
