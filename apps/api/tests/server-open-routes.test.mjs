// Страховка шага 0 (модульный монолит): точный состав маршрутов server.js.
// Дополняет mount-auth.test.mjs: там порог «роутеров не меньше 14» и выборочные
// проверки; здесь — полный зафиксированный список. Новый открытый маршрут или
// новый роутер под /api потребует осознанной правки этого списка, случайное
// открытие или потеря requireUser уронит тест.
//
// Поведенческий запрос «401 без входа» без реальной БД невозможен: настоящий
// requireUser тянет loadUser из store.js и пул pg, а server.js при импорте
// требует JWT_SECRET и сам вызывает app.listen (server.js:85, :711). Поэтому
// разбор текстовый, как в mount-auth.test.mjs.
//
// Запуск: node --test apps/api/tests/server-open-routes.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf построчный разбор не находит маршруты.
const source = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const lines = source.split('\n');

// Прямые объявления маршрутов: app.get/post/patch/delete('/api…', …).
function collectDirectRoutes(text) {
  const routes = [];
  for (const line of text.split('\n')) {
    const match = line.match(/^app\.(get|post|patch|delete)\(\s*'(\/api[^']*)'\s*,\s*(.*)$/);
    if (!match) continue;
    routes.push({ method: match[1], path: match[2], args: match[3] });
  }
  return routes;
}

test('без входа открыты ровно двенадцать маршрутов', () => {
  const open = collectDirectRoutes(source)
    .filter(route => !route.args.includes('requireUser'))
    .map(route => route.method + ' ' + route.path)
    .sort();
  assert.deepEqual(open, [
    'get /api/csrf-token',
    'get /api/health',
    'get /api/ready',
    'post /api/auth/forgot-password',
    'post /api/auth/google',
    'post /api/auth/google/code',
    'post /api/auth/login',
    'post /api/auth/logout',
    'post /api/auth/register',
    'post /api/auth/resend-verification',
    'post /api/auth/reset-password',
    'post /api/auth/verify-email'
  ], 'состав открытых маршрутов изменился — новое отверстие в авторизации или случайно закрытый вход');
});

test('все остальные прямые маршруты server.js закрыты requireUser', () => {
  const closed = collectDirectRoutes(source)
    .filter(route => route.args.includes('requireUser'))
    .map(route => route.method + ' ' + route.path)
    .sort();
  assert.deepEqual(closed, [
    'delete /api/account',
    'get /api/account/deletion-preview',
    'get /api/auth/me',
    'get /api/modules',
    'patch /api/auth/profile',
    'post /api/auth/email-change/confirm',
    'post /api/auth/email-change/request',
    'post /api/auth/logout-all'
  ], 'состав закрытых прямых маршрутов изменился — сверить с server.js');
});

test('под /api смонтировано ровно семнадцать роутеров, каждый за requireUser', () => {
  const mounts = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^app\.use\(\s*'(\/api[^']*)'\s*,\s*(.*)$/);
    if (!match) continue;
    const routerName = (match[2].match(/\b(\w+Router)\b/) || [])[1];
    if (!routerName) continue;
    mounts.push({ line: i + 1, path: match[1], router: routerName, args: match[2] });
  }

  assert.deepEqual(mounts.map(m => m.path + ' ' + m.router).sort(), [
    '/api archiveCatalogRouter',
    '/api backupRouter',
    '/api dnaRouter',
    '/api dnaToolsRouter',
    '/api genealogyRouter',
    '/api homeRouter',
    '/api joinRequestsRouter',
    '/api messagesRouter',
    '/api plansRouter',
    '/api profilesRouter',
    '/api searchRouter',
    '/api treeToolsRouter',
    '/api userAvatarRouter',
    '/api ydnaRouter',
    '/api/admin adminRouter',
    '/api/auth/totp adminMfaRouter',
    '/api/grandma-ref grandmaRefRouter'
  ], 'состав смонтированных роутеров изменился — новый модуль вносится в список осознанно');

  const unprotected = mounts.filter(m => !m.args.includes('requireUser'));
  assert.deepEqual(
    unprotected.map(m => `${m.path} ${m.router} (строка ${m.line})`),
    [],
    'роутер без requireUser — гостевого доступа в проекте нет'
  );
});

test('админские роутеры дополнительно закрыты requireAdmin', () => {
  const admin = lines.find(line => line.includes('adminRouter') && line.startsWith('app.use('));
  assert.ok(admin.includes('requireAdmin'), 'adminRouter должен требовать администратора (server.js:650)');
  assert.ok(admin.includes('requireAdminMfa'), 'adminRouter должен требовать второй фактор (server.js:650)');
  const grandma = lines.find(line => line.includes('grandmaRefRouter') && line.startsWith('app.use('));
  assert.ok(grandma.includes('requireAdmin'), 'grandmaRefRouter должен требовать администратора (server.js:651)');
});
