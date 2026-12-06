// GET /api/ready: процесс жив и база отвечает. /api/health остаётся проверкой одного процесса.
export function createReadyHandler({ ping, timeoutMs = 3000 }) {
  // Пока прошлая проверка не вернулась, новая не начинается: при зависшей базе
  // частые запросы иначе заняли бы весь пул соединений.
  let inFlight = null;
  return async (_req, res) => {
    inFlight ||= Promise.resolve().then(ping).finally(() => { inFlight = null; });
    let timer;
    try {
      await Promise.race([inFlight, new Promise((_resolve, reject) => { timer = setTimeout(reject, timeoutMs, new Error('READY_TIMEOUT')); })]);
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    } finally {
      clearTimeout(timer);
    }
  };
}
