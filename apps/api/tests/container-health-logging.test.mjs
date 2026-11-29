// Проверка состояния и ротация журналов контейнеров (этап A3).
//
//   1. В образе api есть HEALTHCHECK на /api/health. Маршрут не требует входа и
//      не ходит в базу, поэтому «здоров» означает «процесс отвечает».
//   2. Все сервисы боевого compose пишут журнал с ограничением размера, иначе
//      json-файл Docker растёт без предела и забивает диск.
//
// Тест читает исходный текст: Docker в тестовом прогоне не запускается.
//
// Запуск: node --test apps/api/tests/container-health-logging.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const dockerfile = read('../Dockerfile');
const compose = read('../../../docker-compose.yml');
const server = read('../src/server.js');

test('образ api проверяет /api/health, и этот маршрут есть в сервере', () => {
  assert.match(dockerfile, /^HEALTHCHECK /m, 'нет HEALTHCHECK в Dockerfile');
  assert.match(dockerfile, /\/api\/health/, 'проверка не обращается к /api/health');
  assert.match(dockerfile, /--start-period=\d+s/, 'нет времени на запуск перед первой проверкой');
  assert.match(server, /app\.get\('\/api\/health'/, 'в server.js нет маршрута /api/health');
});

test('compose: у каждого сервиса заданы пределы памяти и процессоров', () => {
  const names = [...compose.matchAll(/^ {4}container_name: (\S+)/gm)].map((m) => m[1]);
  const limits = [...compose.matchAll(/^ {10}memory: (\S+)\n {10}cpus: "([\d.]+)"/gm)];
  assert.equal(limits.length, names.length, 'не у каждого сервиса есть memory и cpus в deploy.resources.limits');
  for (const [, memory, cpus] of limits) {
    assert.match(memory, /^\d+[mg]$/, 'память задана не в мегабайтах или гигабайтах: ' + memory);
    assert.ok(Number(cpus) > 0 && Number(cpus) <= 12, 'процессоров больше, чем на сервере (12): ' + cpus);
  }
});

test('compose: ограничение журнала задано один раз и применено ко всем сервисам', () => {
  assert.match(compose, /x-logging: &default-logging/, 'нет общего описания журнала');
  assert.match(compose, /max-size: "10m"/, 'нет предела размера файла журнала');
  assert.match(compose, /max-file: "5"/, 'нет предела числа файлов журнала');

  const names = [...compose.matchAll(/^ {4}container_name: (\S+)/gm)].map((m) => m[1]);
  assert.deepEqual(names.sort(), ['gamlb-api', 'gamlb-dna-worker', 'gamlb-postgres', 'gamlb-search-worker', 'gamlb-vault', 'gamlb-vault-unseal', 'gamlb-web']);
  const withLogging = [...compose.matchAll(/^ {4}logging: \*default-logging$/gm)].length;
  assert.equal(withLogging, names.length, 'не у каждого сервиса есть logging: *default-logging');
});
