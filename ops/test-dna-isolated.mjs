// Запуск ДНК-скриптов, которым нужна отдельная пустая база (часть test:copy):
// scripts/test-dna-privacy.mjs и scripts/test-dna-owner-postgres.mjs.
//
// Они принимают только localhost:55439/gamlb_dna_audit_test с пользователем
// dna_audit. Такая база поднимается для каждого скрипта отдельным контейнером в
// сетевом пространстве контейнера api: для api это localhost, на хосте и в сети
// копии порт не открывается (listen_addresses=localhost), поэтому вход без
// пароля. Данные лежат в памяти (tmpfs) и исчезают вместе с контейнером.
//
// Запуск на ПК из корня репозитория, тестовая копия уже поднята:
//   node ops/test-dna-isolated.mjs
// Другой compose-проект задаётся переменной COMPOSE_PROJECT_NAME.

import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const composeFile = fileURLToPath(new URL('../docker-compose.test.yml', import.meta.url));
const compose = ['compose', '-f', composeFile];

const PORT = '55439';
const DB = 'gamlb_dna_audit_test';
const USER = 'dna_audit';
const DATABASE_URL = `postgresql://${USER}@localhost:${PORT}/${DB}`;
const READY_ATTEMPTS = 60;
const SCRIPTS = ['test-dna-privacy.mjs', 'test-dna-owner-postgres.mjs'];

// Ctrl+C прерывает дочерний docker, а этот процесс должен дожить до уборки.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {});

function docker(args, { capture = false } = {}) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit']
  });
  if (result.error) throw result.error;
  return { code: result.status ?? 1, out: (result.stdout || '').trim(), err: (result.stderr || '').trim() };
}

function must(args, what, options) {
  const result = docker(args, options);
  if (result.code !== 0) {
    const error = new Error(`${what}: код ${result.code}${result.err ? `\n${result.err}` : ''}`);
    error.exitCode = result.code;
    throw error;
  }
  return result.out;
}

function inApi(script) {
  return [...compose, 'exec', '-T', '-e', `DATABASE_URL=${DATABASE_URL}`, 'api', 'node', ...script];
}

async function waitForDatabase(name) {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
    // По TCP: временный сервер первичной инициализации по TCP не отвечает.
    const ready = docker(['exec', name, 'pg_isready', '-h', '127.0.0.1', '-p', PORT, '-U', USER, '-d', DB], { capture: true });
    if (ready.code === 0) return;
    await sleep(1000);
  }
  docker(['logs', '--tail', '30', name]);
  throw new Error(`временная база не поднялась за ${READY_ATTEMPTS} с`);
}

async function main() {
  const api = must([...compose, 'ps', '-q', 'api'], 'не найден контейнер api', { capture: true });
  if (!api) throw new Error('контейнер api не запущен: сначала поднимите тестовую копию (npm run test:up)');
  const project = must(['inspect', '-f', '{{ index .Config.Labels "com.docker.compose.project" }}', api],
    'не определён compose-проект', { capture: true });

  // Имя одно на проект: занятое имя означает параллельный прогон или остаток
  // прерванного. Чужой контейнер скрипт не удаляет, а останавливается.
  const name = `${project}-dna-audit-db`;
  for (const script of SCRIPTS) await runOnFreshDatabase(api, name, script);
}

async function runOnFreshDatabase(api, name, script) {
  const started = docker([
    'run', '-d', '--name', name,
    '--network', `container:${api}`,
    '--tmpfs', '/var/lib/postgresql/data',
    '-e', `POSTGRES_USER=${USER}`,
    '-e', `POSTGRES_DB=${DB}`,
    '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
    'postgres:16-alpine',
    '-p', PORT, '-c', 'listen_addresses=localhost'
  ], { capture: true });
  if (started.code !== 0) {
    throw new Error(`временная база не создана:\n${started.err}\n` +
      `Если это остаток прерванного прогона: docker rm -f ${name}`);
  }
  const id = started.out;

  try {
    await waitForDatabase(id);
    must(inApi(['scripts/migrate.js', 'up']), 'миграции временной базы не применились', { capture: true });
    must(inApi([`scripts/${script}`]), `${script} не прошёл`);
  } finally {
    const removed = docker(['rm', '-f', '-v', id], { capture: true });
    if (removed.code !== 0) {
      console.error(`Временная база не удалена, удалите вручную: docker rm -f ${name}\n${removed.err}`);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = error.exitCode || 1;
});
