// Проверка того, что ни один роутер не смонтирован без проверки сессии.
//
// Гостевого доступа в проекте нет: сайт целиком за регистрацией (решение
// владельца 13.09.2026). Правило легко нарушить случайно — достаточно
// добавить `app.use('/api', новыйRouter)` по образцу соседней строки и не
// заметить, что образец был взят из старой, открытой пары. Тест читает
// исходник server.js и падает на такой строке.
//
// База и сеть не нужны: разбирается текст файла, как в thumbnail.test.mjs.
//
// Запуск: node --test apps/api/tests/mount-auth.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf файл читается с CRLF, и построчный разбор не находит маршруты.
const source = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/**
 * Собирает все вызовы app.use, у которых первым аргументом идёт строковый
 * путь, начинающийся с /api. Возвращает массив { line, path, args }.
 */
function collectApiMounts(text) {
  const mounts = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(/^app\.use\(\s*'(\/api[^']*)'\s*,\s*(.*)$/);
    if (!match) continue;
    mounts.push({ line: i + 1, path: match[1], args: match[2] });
  }
  return mounts;
}

/**
 * Монтирование роутера отличается от монтирования обычной middleware по имени
 * последнего аргумента: роутеры в server.js называются <что-то>Router.
 */
function isRouterMount(args) {
  return /\b\w+Router\b/.test(args);
}

test('каждый роутер под /api смонтирован за requireUser', () => {
  const mounts = collectApiMounts(source).filter((m) => isRouterMount(m.args));

  assert.ok(mounts.length >= 14, `роутеров найдено ${mounts.length}, ожидалось не меньше 14 — изменился формат server.js?`);

  const unprotected = mounts.filter((m) => !m.args.includes('requireUser'));
  assert.deepEqual(
    unprotected.map((m) => `${m.path} (строка ${m.line}): ${m.args.trim()}`),
    [],
    'роутер смонтирован без requireUser — гостевого доступа в проекте нет'
  );
});

test('plansRouter и searchRouter закрыты входом', () => {
  const mounts = collectApiMounts(source);

  for (const name of ['plansRouter', 'searchRouter']) {
    const mount = mounts.find((m) => m.args.includes(name));
    assert.ok(mount, `${name} не смонтирован в server.js`);
    assert.ok(
      mount.args.includes('requireUser'),
      `${name} смонтирован без requireUser (строка ${mount.line})`
    );
  }
});

test('маршруты входа и регистрации остаются доступными без сессии', () => {
  // Обратная сторона правила: закрыть всё нельзя, иначе войти будет некуда.
  // Эти маршруты объявлены прямо в server.js через app.post/app.get без
  // requireUser — тест фиксирует, что их случайно не закрыли вместе со всем
  // остальным.
  const openRoutes = [
    "app.post('/api/auth/register'",
    "app.post('/api/auth/login'",
    "app.post('/api/auth/verify-email'",
    "app.post('/api/auth/forgot-password'",
    "app.post('/api/auth/reset-password'",
    "app.get('/api/health'"
  ];

  for (const route of openRoutes) {
    const index = source.indexOf(route);
    assert.notEqual(index, -1, `${route} не найден в server.js`);
    const declaration = source.slice(index, index + route.length + 40);
    assert.ok(
      !declaration.includes('requireUser'),
      `${route} закрыт requireUser — без него невозможно войти`
    );
  }
});
