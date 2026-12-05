// Очередь по ключу в памяти процесса: задачи одного ключа выполняются по одной в порядке вызова,
// разных ключей — параллельно. Другие процессы API эту очередь не видят.
export function createKeyedQueue() {
  // Ключ → промис, который выполнится после последней поставленной задачи и не отклоняется.
  const tails = new Map();

  function run(key, task) {
    const result = (tails.get(key) || Promise.resolve()).then(() => task());
    const release = () => {
      if (tails.get(key) === tail) tails.delete(key);
    };
    const tail = result.then(release, release);
    tails.set(key, tail);
    return result;
  }

  return { run, size: () => tails.size };
}
