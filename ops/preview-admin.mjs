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
const fileId = '11111111-1111-4111-8111-111111111111';
const auditSamples = [
  ['ADMIN_FILE_RESTORED', 'admin_file', fileId, 'Перепись_тест.xlsx', { fileName: 'Перепись_тест.xlsx' }],
  ['ADMIN_FILE_HIDDEN', 'admin_file', fileId, 'Перепись_тест.xlsx', { fileName: 'Перепись_тест.xlsx' }],
  ['ADMIN_FILE_DOWNLOADED', 'admin_file', fileId, 'Перепись_тест.xlsx', { fileName: 'Перепись_тест.xlsx', extension: '.xlsx' }],
  ['ADMIN_FILE_UPLOADED', 'admin_file', fileId, 'Перепись_тест.xlsx', { fileName: 'Перепись_тест.xlsx', size: 366969, extension: '.xlsx', declaredMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
  ['USER_UPDATED', 'user', 'u3', 'Test Peter 4', { before: { role: 'moderator' }, after: { role: 'user' } }],
  ['ADMIN_SETTING_UPDATED', 'admin_setting', 'search_tree_persons', null, { before: { value: false }, after: { value: true } }],
  ['ADMIN_SETTING_UPDATED', 'admin_setting', 'admin_ip_allowlist', null, { before: { list: [] }, after: { list: ['203.0.113.5', '127.0.0.1'] } }],
  ['USER_UPDATED', 'user', 'u3', 'Test Peter 4', { role: 'moderator' }],
  ['TREE_VISIBILITY_UPDATED', 'tree', 't1', 'Дерево 2', { before: { visibility: 'private' }, after: { visibility: 'tree_members' } }],
  ['SYSTEM_MESSAGE_SENT', 'user', 'ALL', null, { email: 'ALL', title: 'Тестовая рассылка', recipients: 120 }],
  ['GM_IMPORT_LOADED', 'gm_import', '1', null, { fileName: 'gm2610.ged', size: 536358950, people: 1688018, families: 540381 }],
  ['LOGIN_RECORDS_PURGED', 'login_records', null, null, { olderThanDays: 30, loginEvents: 0, loginFailures: 2 }]
];
// Записи за несколько дней: группы по дням и очистка старше 7 дней (D59).
const entries = auditSamples.map(([action, targetType, targetId, targetName, details], i) => ({
  id: `a${i}`, createdAt: minutesAgo(10 + i * 60 * 20), actorName: action === 'LOGIN_RECORDS_PURGED' ? null : 'Тест Иван 1', actorId: action === 'LOGIN_RECORDS_PURGED' ? null : 'u0',
  action, targetType, targetId, targetName, details
}));

const flags = { searchTreePersons: { value: true, available: true } };
const allowlist = [];
// Архив документов и разбор таблицы — выдуманные строки, не файл владельца.
const archive = [
  { id: '11111111-1111-4111-8111-111111111111', fileName: 'Перепись_тест.xlsx', extension: '.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sizeBytes: 24576, sha256: 'b1946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184', createdAt: minutesAgo(30), deletedAt: null, uploadedBy: 'Тест Иван 1', records: 0 },
  { id: '22222222-2222-4222-8222-222222222222', fileName: 'Kirchenbuch_test.pdf', extension: '.pdf', mimeType: 'application/pdf', sizeBytes: 3500000, sha256: 'c2946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184', createdAt: minutesAgo(300), deletedAt: null, uploadedBy: 'Тест Иван 1', records: null }
];
const sheetRows = [
  { row: 1, cells: { F: 'Тестовая перепись (подставные данные)' } },
  { row: 22, cells: { B: 'VILLAGE / RESIDENT', D: 'GM-#', E: 'P-#', F: "Father's P-#", G: 'COMMENTS' } },
  { row: 23, cells: { B: 'Тестдорф' } },
  { row: 24, cells: { C: 'Тестов, Иван', D: 'nm' } },
  { row: 25, cells: { C: 'Тестова, Анна', D: '660559', E: '551', F: '543', G: '(1718-)' } },
  { row: 26, cells: { C: 'Третий, Пётр', D: '100?' } },
  { row: 41, cells: { B: 'REFERENCES:' } }
];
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
  if (p === '/api/admin/overview') return json(res, { stats: { users: users.length, fileUsers: users.length, trees: trees.length, persons: 10, events: 9, database: 'connected', mediaFiles: 12, mediaBytes: 50331648, relationships: 14, usersGrowthPercent: 12, newUsers30: 13, disk: { total: 5 * 1024 ** 4, used: 1.2 * 1024 ** 4, available: 3.8 * 1024 ** 4, percent: 24 }, lastImport: { fileName: 'gm2610.ged', people: 1688018, loadedAt: minutesAgo(120) }, averageResponseHours: 2.4 }, recentUsers: users.slice(0, 7), environment: 'preview' });
  if (p === '/api/admin/search') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    return json(res, { users: users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)).slice(0, 5), trees: trees.filter((t) => t.name.toLowerCase().includes(q)).map((t) => ({ id: t.id, name: t.name, ownerName: t.owner.name })).slice(0, 5), reference: q ? [{ gm: '660559', givenName: 'Johann', surname: 'Martens', birthDate: 'ABT 1804' }] : [], persons: flags.searchTreePersons.value ? [{ id: 'p1', givenName: 'Johann', surname: 'Martens', birth: '1804', death: '1870', treeName: trees[0].name, ownerName: trees[0].owner.name }] : null });
  }
  if (p === '/api/admin/settings/flags') {
    if (req.method === 'PATCH') flags.searchTreePersons.value = Boolean((await readBody(req)).searchTreePersons);
    return json(res, flags);
  }
  if (p === '/api/admin/media') {
    const files = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, name: `foto_${1890 + i}.jpg`, mimeType: 'image/jpeg', sizeBytes: 1024 * 1024 * (i + 1), createdAt: minutesAgo(i * 300), treeName: trees[i % trees.length].name, ownerName: trees[i % trees.length].owner.name }));
    const r = page(url, files);
    return json(res, { files: r.slice, total: r.total, limit: r.limit, offset: r.offset });
  }
  if (p === '/api/admin/privacy') return json(res, { visibility: [{ visibility: 'private', count: 4 }, { visibility: 'public', count: 1 }, { visibility: 'tree_members', count: 2 }], persons: { total: 10, living: 6, private: 1 }, dna: { total: 3, sharing: 2 } });
  if (/^\/api\/admin\/db\/imports\/1\/delete-preview$/.test(p)) return json(res, { fileName: 'gm2610.ged', people: 1688018, families: 540381 });
  if (p === '/api/admin/db') return json(res, { available: true, softDelete: true, purge: true, job: null, imports: [
    { id: '3', fileName: 'gm2510.ged', sha256: 'b4e2', people: 1690112, families: 540990, sources: 12100, loadedAt: minutesAgo(4000), fileSize: 561000000, uploadedBy: 'Тест Иван 1', deletedAt: null, purgedAt: minutesAgo(3000), purgedBy: 'Тест Иван 1', purgedPeople: 2094, purgedFamilies: 609 },
    { id: '2', fileName: 'gm2409.ged', sha256: 'c5f3', people: 1500000, families: 500000, sources: 12000, loadedAt: minutesAgo(9000), fileSize: 520000000, uploadedBy: 'Тест Иван 1', deletedAt: minutesAgo(8000), purgedAt: null },{ id: '1', fileName: 'gm2610.ged', sha256: 'a3f19c0d5e7b2c4f8e1a9d6b3c5e7f9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e', people: 1688018, families: 540381, sources: 12121, loadedAt: minutesAgo(120), fileSize: 562036736, uploadedBy: 'Тест Иван 1', deletedAt: null }], treeImports: [{ id: '1', fileName: 'familie.ged', sizeBytes: 482304, people: 412, families: 130, relationships: 540, createdAt: minutesAgo(600), treeName: trees[0].name, userName: trees[0].owner.name }] });
  if (p === '/api/admin/db/files' && req.method === 'GET') return json(res, { available: true, records: true, files: archive });
  if (p === '/api/admin/db/files' && req.method === 'POST') { req.resume(); return json(res, { error: 'FILE_DUPLICATE' }, 409); }
  const fileAction = p.match(/^\/api\/admin\/db\/files\/([^/]+)(\/.*)?$/);
  if (fileAction) {
    const item = archive.find((f) => f.id === fileAction[1]);
    const rest = fileAction[2] || '';
    if (!item) return json(res, { error: 'FILE_NOT_FOUND' }, 404);
    if (rest === '' && req.method === 'DELETE') { item.deletedAt = new Date().toISOString(); return json(res, { ok: true }); }
    if (rest === '/restore') { item.deletedAt = null; return json(res, { ok: true }); }
    if (rest === '/sheets') return json(res, { sheets: ['Sheet1', 'Sheet2'], sheet: 'Sheet1', totalRows: sheetRows.length, columns: ['B', 'C', 'D', 'E', 'F', 'G'], rows: sheetRows });
    if (rest === '/records/check') {
      const body = await readBody(req);
      const recs = sheetRows.filter((r) => r.row > Number(body.headerRow || 0) && (!body.endRow || r.row <= Number(body.endRow)) && r.cells[body.columns?.name]);
      return json(res, { sheet: body.sheet, records: recs.length, villages: 1, linked: 2, alreadySaved: 0, referenceInstalled: true, notLinkedTotal: 1, withoutNameTotal: 0, villageRows: [{ row: 23, village: 'Тестдорф' }], withoutName: [],
        sample: recs.map((r) => ({ row: r.row, village: 'Тестдорф', villageRow: 23, name: r.cells.C, gm: r.cells.D || null, gmNumber: /^\d+$/.test(r.cells.D || '') ? r.cells.D : null, p: r.cells.E || null, father: r.cells.F || null, comment: r.cells.G || null })),
        notLinked: [{ row: 24, name: 'Тестов, Иван', gm: 'nm', reason: 'GM_NOT_EXACT' }] });
    }
    if (rest === '/records' && req.method === 'POST') { item.records = 3; return json(res, { records: 3, inserted: 3, skipped: 0 }); }
    if (rest === '/records') return json(res, { total: 3, limit: 50, offset: 0, referenceInstalled: true, records: [
      { id: '1', sheet: 'Sheet1', row: 24, village: 'Тестдорф', villageRow: 23, name: 'Тестов, Иван', gm: 'nm', gmNumber: null, p: null, father: null, comment: null, gmGivenName: null, gmSurname: null, gmBirth: null },
      { id: '2', sheet: 'Sheet1', row: 25, village: 'Тестдорф', villageRow: 23, name: 'Тестова, Анна', gm: '660559', gmNumber: '660559', p: '551', father: '543', comment: '(1718-)', gmGivenName: 'Johann', gmSurname: 'Martens', gmBirth: 'ABT 1804' }] });
  }
  if (p === '/api/admin/ip/stats') {
    const days = Number(url.searchParams.get('days')) === 7 ? 7 : 30;
    return json(res, { days, retentionDays: 30, geoip: { status: 'ready', ranges: 710834 }, countries: days === 7
      ? [{ country: 'DE', logins: 9, failures: 1, users: 3 }, { country: null, logins: 2, failures: 0, users: 1 }]
      : [{ country: 'DE', logins: 41, failures: 4, users: 6 }, { country: 'RU', logins: 7, failures: 2, users: 2 }, { country: 'US', logins: 1, failures: 3, users: 1 }, { country: null, logins: 5, failures: 0, users: 1 }] });
  }
  if (p === '/api/admin/ip/logins') {
    const list = [
      { kind: 'ok', id: '1', createdAt: minutesAgo(5), ip: '203.0.113.5', country: 'DE', detail: 'password', userName: 'Тест Иван 1', email: 'test0@example.test' },
      { kind: 'failed', id: '2', createdAt: minutesAgo(40), ip: '198.51.100.23', country: 'RU', detail: 'INVALID_CREDENTIALS', userName: null, email: 'unknown@example.test' },
      { kind: 'ok', id: '3', createdAt: minutesAgo(90), ip: '2001:db8::5', country: 'NL', detail: 'google', userName: 'Test Anna 3', email: 'test2@example.test' },
      { kind: 'failed', id: '4', createdAt: minutesAgo(200), ip: '203.0.113.9', country: 'DE', detail: 'INVALID_2FA_CODE', userName: 'Тест Иван 1', email: 'test0@example.test' }
    ];
    const r = page(url, list);
    return json(res, { entries: r.slice, total: r.total, limit: r.limit, offset: r.offset });
  }
  if (p === '/api/admin/settings/ip-allowlist') {
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const next = (body.list || []).map((s) => String(s).trim()).filter(Boolean);
      if (next.length && !next.includes('127.0.0.1')) return json(res, { error: 'OWN_IP_REQUIRED', currentIp: '127.0.0.1' }, 409);
      allowlist.length = 0; allowlist.push(...next);
    }
    return json(res, { list: allowlist, available: true, currentIp: '127.0.0.1', switchedOff: false, max: 100 });
  }
  if (p === '/api/admin/security') return json(res, { failures: [{ id: 'f1', email: 'unknown@example.test', ip: '203.0.113.5', reason: 'INVALID_CREDENTIALS', createdAt: minutesAgo(15) }] });
  if (p === '/api/admin/moderation/reports') return json(res, { reports });
  const reportPatch = p.match(/^\/api\/admin\/moderation\/reports\/([^/]+)$/);
  if (reportPatch && req.method === 'PATCH') {
    const report = reports.find((r) => r.id === reportPatch[1]);
    if (!report) return json(res, { error: 'REPORT_NOT_FOUND' }, 404);
    report.status = (await readBody(req)).status || report.status;
    return json(res, { report });
  }
  if (p === '/api/admin/audit/purge' || p === '/api/admin/changes/purge') {
    const before = new Date(Date.now() - 168 * 3600000).toISOString();
    const list = p.includes('/audit/') ? entries : [];
    const old = list.filter((e) => e.createdAt < before);
    if (req.method !== 'POST') return json(res, { kind: p.includes('/audit/') ? 'audit' : 'changes', count: old.length, before });
    for (const e of old) list.splice(list.indexOf(e), 1);
    if (p.includes('/audit/')) entries.unshift({ id: `a${Date.now()}`, createdAt: new Date().toISOString(), actorName: 'Тест Иван 1', actorId: 'u0', action: 'JOURNAL_PURGED', targetType: 'journal', targetId: 'audit', targetName: null, details: { journal: 'audit', olderThan: before, removed: old.length } });
    return json(res, { kind: p.includes('/audit/') ? 'audit' : 'changes', removed: old.length, before });
  }
  if (p === '/api/admin/audit') {
    const action = url.searchParams.get('action');
    const r = page(url, action ? entries.filter((e) => e.action === action) : entries);
    return json(res, { entries: r.slice, total: r.total, limit: r.limit, offset: r.offset });
  }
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
