// Живость процесса dna-worker. Своего HTTP-порта у него нет, поэтому он пишет отметку в файл,
// а HEALTHCHECK контейнера (scripts/dna-worker-health.js) оценивает её.
// Отметок две: последний успешный опрос очереди и последнее продвижение обработки — они идут
// независимо, и обработка может зависнуть при работающем опросе.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Пороги — решение владельца 05.12.2026. С запасом над пределами отдельных шагов:
// запрос к базе 120 с, сравнение 45 с, запрос ключа 10 с.
export const POLL_STALE_MS = 180000;
export const PROGRESS_STALE_MS = 300000;
const WRITE_INTERVAL_MS = 5000;

export function healthFilePath(env = process.env) {
  return env.DNA_WORKER_HEALTH_FILE || path.join(tmpdir(), 'gamlb-dna-worker-health.json');
}

export function evaluateHealth(state, now = Date.now()) {
  if (!state || !Number.isFinite(state.polledAt) || typeof state.busy !== 'boolean' || (state.busy && !Number.isFinite(state.progressAt))) {
    return { ok: false, reason: 'нет отметки живости' };
  }
  const sincePoll = now - state.polledAt;
  if (sincePoll > POLL_STALE_MS) return { ok: false, reason: `опрос очереди не проходил ${Math.round(sincePoll / 1000)} с` };
  const sinceProgress = now - state.progressAt;
  if (state.busy && sinceProgress > PROGRESS_STALE_MS) return { ok: false, reason: `обработка не продвигается ${Math.round(sinceProgress / 1000)} с` };
  return { ok: true, reason: 'работает' };
}

export function readHeartbeat(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

export function createHeartbeat({ file = healthFilePath(), activity, now = Date.now, intervalMs = WRITE_INTERVAL_MS }) {
  // Запуск считается опросом: до первого прохода очереди идёт разовая проверка при старте.
  let polledAt = now();
  let timer = null;
  function write() {
    try {
      // Запись через переименование: проверка не должна увидеть наполовину записанный файл.
      writeFileSync(file + '.tmp', JSON.stringify({ polledAt, ...activity() }));
      renameSync(file + '.tmp', file);
    } catch (error) {
      console.error('[dna-worker] отметка живости не записана:', error.code || 'HEALTH_WRITE_ERROR');
    }
  }
  return {
    write,
    markPolled() { polledAt = now(); write(); },
    start() { write(); timer = setInterval(write, intervalMs); },
    stop() { clearInterval(timer); timer = null; }
  };
}
