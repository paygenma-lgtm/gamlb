// Остановка API по SIGTERM: новые соединения не принимаются, начатые запросы дорабатывают,
// затем закрывается пул. Оба срока в сумме меньше 10 с — после них Docker убивает контейнер.
export async function shutdownServer({ server, closePool, timeoutMs = 7000, poolTimeoutMs = 2000, sweepMs = 100 }) {
  let forced = false;
  await new Promise((resolve) => {
    // Соединение nginx становится свободным после ответа и само не закрывается.
    const sweep = setInterval(() => server.closeIdleConnections(), sweepMs);
    const deadline = setTimeout(() => { forced = true; server.closeAllConnections(); }, timeoutMs);
    server.close(() => { clearInterval(sweep); clearTimeout(deadline); resolve(); });
  });
  let timer;
  try {
    await Promise.race([closePool(), new Promise((resolve) => { timer = setTimeout(resolve, poolTimeoutMs); })]);
  } finally {
    clearTimeout(timer);
  }
  return { forced };
}
