// Подготовка тестовой копии (docker-compose.test.yml) к npm run test:copy:
// миграции применяются владельцем схемы, затем создаётся роль приложения gamlb_app
// (ops/db/app-role.sql). После этого api и воркеры копии работают так же, как на сервере.
//
// Запуск из корня репозитория, копия должна быть запущена:
//   docker compose -f docker-compose.test.yml up -d --build
//   npm run test:copy:setup
//
// Скрипт повторяем. Пароль роли — тестовый, как и остальные секреты копии; его можно
// задать переменной GAMLB_APP_DB_PASSWORD (та же переменная читается compose).

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const password = process.env.GAMLB_APP_DB_PASSWORD || 'gamlb-test-app-password-0123456789';
const compose = ['compose', '-f', 'docker-compose.test.yml'];

function docker(args, input) {
  const r = spawnSync('docker', [...compose, ...args], { input, stdio: [input ? 'pipe' : 'inherit', 'inherit', 'inherit'] });
  if (r.status !== 0) {
    console.error(`Шаг не удался (код ${r.status}): docker ${[...compose, ...args].join(' ').slice(0, 120)}`);
    process.exit(1);
  }
}

console.log('== Миграции (владелец схемы)');
docker(['exec', '-T', 'api', 'sh', '-c', 'DATABASE_URL=$OWNER_DATABASE_URL node scripts/migrate.js up']);

console.log('== Роль приложения gamlb_app');
docker(
  ['exec', '-T', '-e', `PGOPTIONS=-c gamlb.app_password=${password}`, 'postgres',
    'psql', '-U', 'gamlb', '-d', 'gamlb_test', '-v', 'ON_ERROR_STOP=1', '-q'],
  readFileSync(new URL('./db/app-role.sql', import.meta.url))
);

console.log('== Перезапуск api и воркеров под ролью приложения');
docker(['restart', 'api', 'dna-worker', 'search-worker']);
console.log('Готово: теперь npm run test:copy');
