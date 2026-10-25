// Предпросмотр раздела «ДНК» (согласия на загрузку, сравнение и раскрытие) с подставными
// данными: без Docker, базы и входа. Отдаёт собранный apps/web/dist и выдуманные ответы /api;
// слушает только 127.0.0.1, ничего не пишет на диск и не подключается к базе. Все изменения
// (согласия, загрузка файла) живут в памяти процесса. Правила согласий повторяют сервер:
// файл без rights и storage — 409, раскрытие владельца и дерева — только если оно дано у обеих сторон.
//
// Запуск из корня репозитория (PowerShell 5.1):
//   npm.cmd run build:web
//   node ops/preview-dna.mjs
// Адрес: http://127.0.0.1:8766/app?section=dna (порт — переменная PREVIEW_PORT). Остановка: Ctrl+C.

import http from 'node:http';
import { recordsToBuffer } from '../apps/api/src/dnaGenotypes.js';
import { compareGenotypeStores } from '../apps/api/src/dnaMatcher.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps', 'web', 'dist');
const port = Number(process.env.PREVIEW_PORT || 8766);
const VERSION = '2026-10-v1';

if (!fs.existsSync(path.join(dist, 'app.html'))) {
  console.error('Нет apps/web/dist/app.html. Сначала выполните: npm.cmd run build:web');
  process.exit(1);
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const json = (res, body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const readRaw = (req) => new Promise((resolve) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); });
const readBody = async (req) => { try { return JSON.parse((await readRaw(req)).toString('utf8') || '{}'); } catch { return {}; } };

const TREE = 't1';
const people = [
  { id: 'p1', givenName: 'Иван', surname: 'Тестов', sex: 'male', livingStatus: 'living', names: [{ given_name: 'Иван', surname: 'Тестов', is_primary: true }] },
  { id: 'p2', givenName: 'Анна', surname: 'Тестова', sex: 'female', livingStatus: 'living', names: [{ given_name: 'Анна', surname: 'Тестова', is_primary: true }] }
];

// Свои наборы: первый — без единого согласия, второй — со всеми (чтобы сравнить оба вида).
const profiles = [
  { id: 'k1', tree_id: TREE, person_id: 'p1', given_name: 'Иван', surname: 'Тестов', testing_company: 'MyHeritage', kit_reference: 'KIT-001', tested_at: '2024-05-01', y_haplogroup: 'R1a-M458',
    raw_file_document_id: null, raw_status: null, raw_vendor: null, raw_snp_count: null, raw_y_called_count: null,
    share_for_matching: false, grants: { matching: false, rights: false, storage: false, disclosure: false } },
  { id: 'k2', tree_id: TREE, person_id: 'p2', given_name: 'Анна', surname: 'Тестова', testing_company: '23andMe', kit_reference: 'KIT-002', tested_at: '2023-11-12', y_haplogroup: null,
    raw_file_document_id: 'doc2', raw_status: 'Y_READY', raw_vendor: '23andMe', raw_snp_count: 610000, raw_y_called_count: 0,
    share_for_matching: true, grants: { matching: true, rights: true, storage: true, disclosure: false } }
];
// Чужие стороны совпадений: у первой раскрытие дано, у второй нет.
const foreign = [
  { id: 'm1', matched_profile_id: 'f1', matched_name: 'Tot Fremd', matched_tree_name: 'Fremdes Archiv', matched_owner_name: 'Fremder Nutzer', shared_cm: 1480, shared_segments: 38, largest_segment_cm: 96, estimated_relationship: 'Cousin (подставные данные)', shared_surnames: ['fremd'], other_disclosure: true },
  { id: 'm2', matched_profile_id: 'f2', matched_name: '<Private> Muster', matched_tree_name: 'Musterbaum', matched_owner_name: 'Muster Nutzer', shared_cm: 210, shared_segments: 11, largest_segment_cm: 31, estimated_relationship: 'Distant cousin (подставные данные)', shared_surnames: [], other_disclosure: false }
];

// Explicit synthetic fixture mode for the tools UI; never used by production API.
if (process.env.PREVIEW_DNA_READY === '1') {
  for (const p of profiles) {
    p.raw_file_document_id = 'synthetic-document-' + p.id;
    p.grants.rights = true; p.grants.storage = true; p.grants.matching = true;
    p.share_for_matching = true;
  }
}
const view = (p) => ({
  ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'grants')),
  share_for_matching: p.grants.matching && p.share_for_matching,
  consent_active: p.grants.matching,
  rights_active: p.grants.rights, storage_active: p.grants.storage, disclosure_active: p.grants.disclosure,
  match_count: p.grants.matching ? foreign.length : 0
});
const find = (id) => profiles.find((p) => p.id === id);
const account = { lastName: 'Тестов', firstName: 'Иван', patronymic: '', address: '', email: 'test@example.test' };
let pendingEmail = null;
const meUser = () => ({ id: 'u1', name: [account.lastName, account.firstName, account.patronymic].filter(Boolean).join(' '), email: account.email, role: 'user', number: 7, avatarVisibility,
  lastName: account.lastName, firstName: account.firstName, patronymic: account.patronymic || null, address: account.address || null, hasPassword: previewMode !== 'google' });
let visibility = 'private';
let avatarVisibility = 'everyone';
let previewMode = 'owner';

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;
  let m;
  // Режимы предпросмотра: ?mode=guest — дерево чужое (роль не владелец), ?mode=empty — деревьев нет, ?mode=google — аккаунт без пароля, ?mode=owner — обычный (запоминается в памяти).
  if (url.searchParams.get('mode')) previewMode = url.searchParams.get('mode');
  if (p === '/api/auth/me') return json(res, { user: meUser() });
  // Вкладка «Учётная запись»: профиль, смена пароля кодом (в предпросмотре код 123456), выход на всех устройствах.
  if (p === '/api/auth/profile' && req.method === 'PATCH') {
    const d = await readBody(req);
    const ok = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
    if ((d.lastName !== undefined && !ok(d.lastName, 1, 100)) || (d.firstName !== undefined && !ok(d.firstName, 1, 100))
      || (d.patronymic !== undefined && !ok(d.patronymic, 0, 100)) || (d.address !== undefined && !ok(d.address, 3, 300))) {
      return json(res, { error: 'INVALID_INPUT' }, 400);
    }
    for (const key of ['lastName', 'firstName', 'patronymic', 'address']) if (d[key] !== undefined) account[key] = d[key].trim();
    return json(res, { user: meUser() });
  }
  if (p === '/api/auth/forgot-password' && req.method === 'POST') { await readBody(req); return json(res, { ok: true }); }
  if (p === '/api/auth/reset-password' && req.method === 'POST') {
    const d = await readBody(req);
    if (d.code !== '123456') return json(res, { error: 'INVALID_OR_EXPIRED_CODE' }, 400);
    return json(res, { ok: true });
  }
  // Смена e-mail (в предпросмотре: пароль «pass1234», код 123456, адрес taken@example.test «занят»).
  if (p === '/api/auth/email-change/request' && req.method === 'POST') {
    const d = await readBody(req);
    if (d.password !== 'pass1234') return json(res, { error: 'INVALID_PASSWORD' }, 403);
    if (String(d.newEmail).toLowerCase() === account.email) return json(res, { error: 'SAME_EMAIL' }, 400);
    if (String(d.newEmail).toLowerCase() === 'taken@example.test') return json(res, { error: 'EMAIL_ALREADY_EXISTS' }, 409);
    pendingEmail = String(d.newEmail).toLowerCase();
    return json(res, { ok: true, expiresAt: new Date(Date.now() + 1800000).toISOString() });
  }
  if (p === '/api/auth/email-change/confirm' && req.method === 'POST') {
    const d = await readBody(req);
    if (!pendingEmail || d.code !== '123456') return json(res, { error: 'INVALID_OR_EXPIRED_CODE' }, 400);
    account.email = pendingEmail; pendingEmail = null;
    return json(res, { user: meUser() });
  }  if ((p === '/api/auth/logout-all' || p === '/api/auth/logout') && req.method === 'POST') { res.writeHead(204); return res.end(); }
  if (p === '/api/trees' && req.method === 'GET') {
    if (previewMode === 'empty') return json(res, { trees: [] });
    return json(res, { trees: [{ id: TREE, name: 'Тестовое дерево', visibility, role: previewMode === 'guest' ? 'viewer' : 'owner', owner_id: 'u1', ownerId: 'u1', personsCount: 2 }] });
  }
  if (p === `/api/trees/${TREE}` && req.method === 'PATCH') {
    const d = await readBody(req);
    if (['private', 'tree_members', 'public'].includes(d.visibility)) visibility = d.visibility;
    return json(res, { tree: { id: TREE, visibility } });
  }
  if (p === '/api/auth/avatar/visibility' && req.method === 'PATCH') {
    const d = await readBody(req);
    if (['everyone', 'only_me', 'nobody'].includes(d.visibility)) avatarVisibility = d.visibility;
    return json(res, { user: { id: 'u1', name: 'Тест Пользователь', email: 'test@example.test', role: 'user', avatarVisibility } });
  }
  if (p === `/api/trees/${TREE}/members`) return json(res, { members: [{ id: 'u2', name: 'Тест Участник', email: 'member@example.test' }], invitations: [] });
  if (p === `/api/trees/${TREE}/people`) return json(res, { people });
  if (p === `/api/trees/${TREE}/relationships`) return json(res, { relationships: [] });

  if (p === `/api/trees/${TREE}/dna/profiles` && req.method === 'GET') return json(res, { profiles: profiles.map(view) });
  if (p === `/api/trees/${TREE}/dna/profiles` && req.method === 'POST') {
    const d = await readBody(req);
    const created = { id: 'k' + (profiles.length + 1), tree_id: TREE, person_id: d.personId || null, given_name: null, surname: null, testing_company: d.testingCompany || 'Unbekannt', kit_reference: d.kitReference || null, tested_at: null, y_haplogroup: null, raw_file_document_id: null, raw_status: null, raw_vendor: null, raw_snp_count: null, raw_y_called_count: null, share_for_matching: false, grants: { matching: false, rights: false, storage: false, disclosure: false } };
    profiles.push(created);
    return json(res, { profile: view(created) }, 201);
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)\/file$/)) && req.method === 'POST') {
    const profile = find(m[1]);
    const text = (await readRaw(req)).toString('latin1');
    const field = (name) => new RegExp('name="' + name + '"\\r\\n\\r\\ntrue').test(text);
    const version = (text.match(/name="consentVersion"\r\n\r\n([^\r]*)/) || [])[1];
    if (!profile) return json(res, { error: 'PROFILE_NOT_FOUND' }, 404);
    const given = ['rights', 'storage'].filter(field);
    if (given.length && version !== VERSION) return json(res, { error: 'CONSENT_VERSION_MISMATCH', current: VERSION }, 409);
    const missing = ['rights', 'storage'].filter((k) => !profile.grants[k] && !given.includes(k));
    if (missing.length) return json(res, { error: 'CONSENT_REQUIRED', missing }, 409);
    given.forEach((k) => { profile.grants[k] = true; });
    Object.assign(profile, { raw_file_document_id: 'doc-' + profile.id, raw_status: 'Y_READY', raw_vendor: 'MockLab', raw_snp_count: 600000, raw_y_called_count: 80 });
    return json(res, { documentId: profile.raw_file_document_id, report: { status: 'Y_READY', vendor: 'MockLab', totalSnps: 600000, ySnps: 100, yCalled: 80 } }, 201);
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)\/consent$/))) {
    const profile = find(m[1]);
    if (!profile) return json(res, { error: 'PROFILE_NOT_FOUND' }, 404);
    if (req.method === 'POST') {
      const d = await readBody(req);
      if (d.version !== VERSION) return json(res, { error: 'CONSENT_VERSION_MISMATCH', current: VERSION }, 409);
      const created = !profile.grants.matching;
      profile.grants.matching = true; profile.share_for_matching = true;
      return json(res, { profile: view(profile) }, created ? 201 : 200);
    }
    profile.grants.matching = false; profile.share_for_matching = false;
    return json(res, { profile: view(profile) });
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)\/grants\/(rights|storage|disclosure)$/))) {
    const profile = find(m[1]);
    if (!profile) return json(res, { error: 'PROFILE_NOT_FOUND' }, 404);
    if (req.method === 'POST') {
      const d = await readBody(req);
      if (d.version !== VERSION) return json(res, { error: 'CONSENT_VERSION_MISMATCH', current: VERSION }, 409);
      const created = !profile.grants[m[2]];
      profile.grants[m[2]] = true;
      return json(res, { kind: m[2], active: true }, created ? 201 : 200);
    }
    profile.grants[m[2]] = false;
    return json(res, { kind: m[2], active: false });
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)\/matches$/))) {
    const profile = find(m[1]);
    if (!profile || !profile.grants.matching) return json(res, { matches: [] });
    return json(res, {
      matches: foreign.map((f) => {
        const disclose = profile.grants.disclosure && f.other_disclosure;
        const { other_disclosure, ...rest } = f;
        return { ...rest, profile_id: profile.id, is_auto: true, in_my_tree: false, viewed_at: null, is_new: true, notes: null, age_range: null,
          relationship_key: null, relation_word_key: null, avatar_document_id: null,
          matched_tree_name: disclose ? f.matched_tree_name : null, matched_owner_name: disclose ? f.matched_owner_name : null, matched_tree_id: null, matched_person_id: null,
          shared_surnames: disclose ? f.shared_surnames : [] };
      })
    });
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)$/)) && req.method === 'PATCH') {
    const profile = find(m[1]);
    const d = await readBody(req);
    if (d.shareForMatching === true && !profile.grants.matching) return json(res, { error: 'CONSENT_REQUIRED' }, 409);
    for (const [key, column] of Object.entries({ yHaplogroup: 'y_haplogroup', yHaplogroupSource: 'y_haplogroup_source', mtHaplogroup: 'mt_haplogroup', mtHaplogroupSource: 'mt_haplogroup_source' })) if (d[key] !== undefined) profile[column] = d[key];
    if (d.testingCompany) profile.testing_company = d.testingCompany;
    return json(res, { profile: view(profile) });
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/lineages\/(y|mt)$/))) {
    const field = m[1] === 'y' ? 'y_haplogroup' : 'mt_haplogroup';
    return json(res, { profiles: profiles.map(k => ({ id: k.id, person: [k.given_name, k.surname].filter(Boolean).join(' '), testingCompany: k.testing_company, kitReference: k.kit_reference, haplogroup: k[field], source: k[field + '_source'], lineageConsent: !!k['lineage_' + m[1]], sharing: k.grants.matching && !!k['lineage_' + m[1]] })), matches: [], truncated: false });
  }
  if ((m = p.match(/^\/api\/trees\/[^/]+\/dna\/profiles\/([^/]+)\/lineage-consent\/(y|mt)$/)) && req.method === 'PATCH') {
    const profile = find(m[1]), d = await readBody(req);
    if (!profile) return json(res, { error: 'PROFILE_NOT_FOUND' }, 404);
    if (d.enabled && !profile.grants.matching) return json(res, { error: 'CONSENT_REQUIRED' }, 409);
    profile['lineage_' + m[2]] = !!d.enabled;
    return json(res, { enabled: !!d.enabled });
  }
  if (p === '/api/trees/' + TREE + '/dna/compare' && req.method === 'POST') {
    const d = await readBody(req);
    const chosen = [find(d.profileA), find(d.profileB)];
    if (chosen.some(k => !k)) return json(res, { error: 'PROFILE_NOT_FOUND' }, 404);
    if (chosen.some(k => !k.grants.matching || !k.grants.rights || !k.grants.storage)) return json(res, { error: 'CONSENT_REQUIRED' }, 409);
    const records = Array.from({ length: 710 }, (_, i) => ({ chr: 1, pos: 1000000 + i * 50000, code: 9 }));
    const result = compareGenotypeStores(recordsToBuffer(records), recordsToBuffer(records));
    return json(res, { ...result, profileA: d.profileA, profileB: d.profileB, chromosomeSpans: { 1: records.at(-1).pos }, genomeBuild: '37', method: 'HIR_CANDIDATES_V2', quality: chosen.map(() => ({ totalSnps: 710, noCalls: 0, duplicates: 0, conflicts: 0 })) });
  }
  if (p === `/api/trees/${TREE}/ydna`) {
    return json(res, {
      profiles: profiles.filter((k) => k.y_haplogroup).map((k) => ({ id: k.id, haplogroup: k.y_haplogroup, chain: ['R', 'R1', 'R1a'], branch: 'R', branchKey: null, branchAgeKya: null, person: `${k.given_name} ${k.surname}`, testingCompany: k.testing_company, kitReference: k.kit_reference, sharing: k.grants.matching, disclosure: k.grants.disclosure })),
      matches: profiles.some((k) => k.y_haplogroup && k.grants.matching) ? [{ profileId: 'k1', myHaplogroup: 'R1a-M458', haplogroup: 'R1a-Z93', person: 'Tot Fremd', treeName: profiles[0].grants.disclosure ? 'Fremdes Archiv' : null, ownerName: profiles[0].grants.disclosure ? 'Fremder Nutzer' : null, closeness: 67 }] : []
    });
  }
  // Панель кабинета и шапка читают эти маршруты (пустые, чтобы страница открылась).
  if (p === '/api/messages') return json(res, { messages: [], threads: [], conversations: [], unread: 0, unreadCount: 0 });
  if (p === '/api/forum/colonies') return json(res, { colonies: [] });
  if (p === `/api/trees/${TREE}/anniversaries`) return json(res, { anniversaries: [] });
  if (p === `/api/trees/${TREE}/activity`) return json(res, { activity: [] });
  if (p === `/api/trees/${TREE}/summary`) return json(res, { summary: { people: 2, relationships: 0, events: 0, sources: 0, documents: 0 }, people: 2, relationships: 0, events: 0, sources: 0 });
  if (p === `/api/trees/${TREE}/stats`) return json(res, { documents: 0, people: 2 });
  if (p.startsWith('/api/')) return json(res, {});

  let file = path.join(dist, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  // Общие скрипты шапки и меню (menu.js, header.js, session-guard.js) лежат в apps/web рядом с
  // исходниками, а не в dist: без них список разделов пуст и ?section=dna не открывается.
  const shared = path.join(root, 'apps', 'web', path.basename(p));
  if (/^\/[\w.-]+\.(js|css)$/.test(p) && !fs.existsSync(file) && fs.existsSync(shared)) file = shared;
  else if ((!file.startsWith(dist + path.sep) && file !== shared) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'app.html');
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (path.basename(file) === 'app.html') {
    const banner = '<div style="position:fixed;bottom:8px;left:8px;z-index:99999;background:#b45309;color:#fff;padding:4px 10px;border-radius:8px;font:12px sans-serif">ПРЕДПРОСМОТР · подставные данные, не настоящая база</div>';
    res.end(fs.readFileSync(file, 'utf8').replace('</body>', `${banner}</body>`));
    return;
  }
  fs.createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => console.log(`Предпросмотр ДНК: http://127.0.0.1:${port}/app?section=dna (Ctrl+C — остановить)`));
