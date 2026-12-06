// Запускает команду node с подключением к базе от имени владельца схемы.
//
// В тестовой копии (docker-compose.test.yml) приложение подключено ролью gamlb_app,
// которой нельзя создавать таблицы. Тест мигратора (tests/db/migrator.test.mjs)
// по сути проверяет DDL, поэтому ему нужен владелец, как и самой команде
// migrate.js up на сервере. Остальные тесты идут под ролью приложения.
//
//   node tests/helpers/runAsOwner.mjs --test --test-concurrency=1 tests/db/migrator.test.mjs
//
// OWNER_DATABASE_URL задан в docker-compose.test.yml; без него команда запускается как есть.

import { spawn } from 'node:child_process';

const env = { ...process.env };
if (env.OWNER_DATABASE_URL) env.DATABASE_URL = env.OWNER_DATABASE_URL;
const child = spawn(process.execPath, process.argv.slice(2), { env, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 1));
