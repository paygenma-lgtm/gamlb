// Предпросмотр панели администратора с подставными данными: без Docker, базы и входа.
//
// Отдаёт собранный apps/web/dist и выдуманные ответы /api. Слушает только 127.0.0.1.
// Ничего не пишет на диск и не подключается к базе; все изменения (смена статуса жалобы,
// роли и т. д.) живут в памяти процесса и пропадают при остановке. На странице стоит
// баннер, чтобы выдуманные данные не приняли за настоящие.
//
// Запуск из C:\GAMLB (PowerShell 5.1):
//   npm.cmd run build:web
//   node ops/preview-admin.mjs
// Адрес: http://127.0.0.1:8765/admin (порт — переменная PREVIEW_PORT).
// Остановка: Ctrl+C в том же окне.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps', 'web', 'dist');
const port = Number(process.env.PREVIEW_PORT || 8765);

if (!fs.existsSync(path.join(dist, 'app.html'))) {
  console.error('Нет apps/web/dist/app.html. Сначала выполните: npm.cmd run build:web');
  process.exit(1);
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

const names = ['Тест Иван', 'Тест Мария', 'Test Anna', 'Test Peter', 'Тест Ольга', 'Test Hans', 'Тест Денис'];
const users = Array.from({ length: 120 }, (_, i) => ({
  id: `u${i}`,
  name: `${names[i % names.length]} ${i + 1}`,
  email: `test${i}@example.test`,
  role: i === 0 ? 'admin' : 'user',
  status: i % 17 === 5 ? 'blocked' : 'active',
  createdAt: minutesAgo(i * 600)
}));
const trees = Array.from({ length: 7 }, (_, i) => ({
  id: `t${i}`, ownerId: users[i].id, name: `Дерево ${i + 1}`, description: i % 2 ? 'Описание дерева' : '',
  visibility: ['private', 'tree_members', 'public'][i % 3], createdAt: minutesAgo(i * 900), personsCount: i * 3, owner: users[i]
}));
const reports = [
  { id: 'r1', reason: 'Спам в теме форума', targetType: 'forum_topic', targetId: 'T-17', reporterName: 'Тест Мария 2', createdAt: minutesAgo(60), status: 'new' },
  { id: 'r2', reason: 'Неверные даты', targetType: 'person', targetId: 'P-204', reporterName: 'Test Peter 4', createdAt: minutesAgo(300), status: 'reviewing' },
  { id: 'r3', reason: 'Дубль профиля', targetType: 'person', targetId: 'P-88', reporterName: 'Тест Ольга 5', createdAt: minutesAgo(2900), status: 'resolved' }
];
const actions = ['USER_UPDATED', 'SESSIONS_REVOKED', 'TREE_VISIBILITY_UPDATED', 'MODERATION_REPORT_UPDATED'];
const entries = Array.from({ length: 12 }, (_, i) => ({
  id: `a${i}`, createdAt: minutesAgo(10 + i * 37), actorName: 'Тест Иван 1', actorId: 'u0', action: actions[i % actions.length],
  targetType: 'user', targetId: `u${i}`, details: { before: { role: 'user' }, after: { role: 'moderator' } }
}));

const json = (res, body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve) => { let data = ''; req.on('data', (c) => { data += c; }); req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } }); });
const page = (url, list) => {
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
  const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
  return { slice: list.slice(offset, offset + limit), total: list.length, limit, offset };
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;
  if (p === '/api/auth/me') return json(res, { user: { id: 'u0', role: 'admin', isAdmin: true } });
  if (p === '/api/admin/settings') return json(res, { settings: { environment: 'preview', database: 'не используется', uploads: '—', adminEmail: 'configured' } });
  if (p === '/api/admin/overview') return json(res, { stats: { users: users.length, fileUsers: users.length, trees: trees.length, persons: 10, events: 9, database: 'connected', mediaFiles: 12, mediaBytes: 50331648 }, recentUsers: users.slice(0, 7), environment: 'preview' });
  if (p === '/api/admin/moderation/reports') return json(res, { reports });
  const reportPatch = p.match(/^\/api\/admin\/moderation\/reports\/([^/]+)$/);
  if (reportPatch && req.method === 'PATCH') {
    const report = reports.find((r) => r.id === reportPatch[1]);
    if (!report) return json(res, { error: 'REPORT_NOT_FOUND' }, 404);
    report.status = (await readBody(req)).status || report.status;
    return json(res, { report });
  }
  if (p === '/api/admin/audit') { const r = page(url, entries); return json(res, { entries: r.slice, total: r.total, limit: r.limit, offset: r.offset }); }
  if (p === '/api/admin/changes') return json(res, { entries: [], total: 0, limit: 50, offset: 0 });
  if (p === '/api/admin/users') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const status = url.searchParams.get('status') || '';
    const list = users.filter((u) => (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)) && (!status || u.status === status));
    const r = page(url, list);
    return json(res, { users: r.slice, total: r.total, limit: r.limit, offset: r.offset });
  }
  if (p === '/api/admin/trees') { const r = page(url, trees); return json(res, { trees: r.slice, total: r.total, limit: r.limit, offset: r.offset }); }
  if (p.startsWith('/api/')) return json(res, {});

  let file = path.join(dist, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'app.html');
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (path.basename(file) === 'app.html') {
    const banner = '<div style="position:fixed;bottom:8px;left:8px;z-index:99999;background:#b45309;color:#fff;padding:4px 10px;border-radius:8px;font:12px sans-serif">ПРЕДПРОСМОТР · подставные данные, не настоящая база</div>';
    res.end(fs.readFileSync(file, 'utf8').replace('</body>', `${banner}</body>`));
    return;
  }
  fs.createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => console.log(`Предпросмотр: http://127.0.0.1:${port}/admin (Ctrl+C — остановить)`));
