// Сквозная проверка форума: разделы, фильтры, вложения, права, удаление файлов.
// Роутер поднимается отдельным приложением, пользователь подставляется вручную —
// проверяется сам роутер, а не аутентификация, которая уже покрыта в другом месте.

import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDb } from '../src/db.js';
import communityRouter from '../src/community.js';

// Тест разрушающий: он чистит forum_topics. Чтобы его нельзя было случайно
// направить на живую базу, имя базы обязано содержать "test".
// Имя базы — последний отрезок пути, параметры запроса отбрасываются:
// на сервере адрес может быть и через сокет (?host=/var/run/postgresql).
const dbName = (process.env.DATABASE_URL || '').split('?')[0].split('/').pop();

if (!dbName.includes('test')) {
  console.error(`Отказ: DATABASE_URL указывает на базу "${dbName}". Тест удаляет темы форума и запускается только на базе с "test" в имени.`);
  process.exit(1);
}

const AUTHOR = { id: '11111111-1111-1111-1111-111111111111', role: 'user' };
const ADMIN = { id: '22222222-2222-2222-2222-222222222222', role: 'admin' };
const OTHER = { id: '33333333-3333-3333-3333-333333333333', role: 'user' };

let current = AUTHOR;

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = current; next(); });
app.use('/api', communityRouter);
app.use((err, _req, res, _next) => { res.status(500).json({ error: err.message }); });

const server = app.listen(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}/api`;

let failures = 0;
function check(name, condition, detail) {
  if (condition) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

async function json(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
}

async function upload(postId, files) {
  const form = new FormData();
  for (const file of files) form.append('files', new Blob([file.data], { type: file.type }), file.name);
  const res = await fetch(`${base}/forum/posts/${postId}/attachments`, { method: 'POST', body: form });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
}

// Однопиксельный PNG — настоящий файл, sharp должен сделать из него миниатюру.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64');

// Пользователи с фиксированными uuid, от имени которых идут запросы теста.
// on conflict do nothing — повторный запуск и ручной посев не конфликтуют.
async function seedTestUsers() {
  const rows = [
    [AUTHOR.id, 'a@example.com', 'Автор', 'user'],
    [ADMIN.id,  'b@example.com', 'Админ', 'admin'],
    [OTHER.id,  'c@example.com', 'Чужой', 'user']
  ];
  for (const [id, email, name, role] of rows) {
    await getDb().query(
      'insert into users (id, email, name, password_hash, role) values ($1,$2,$3,$4,$5) on conflict do nothing',
      [id, email, name, 'x', role]);
  }
}

async function main() {
  // Тестовые учётные записи заводятся здесь же, чтобы скрипт не зависел от
  // содержимого базы: на копии, наполненной дампом продакшна, этих uuid нет,
  // и создание темы падало на внешнем ключе forum_topics.created_by.
  await seedTestUsers();
  await getDb().query('delete from forum_topics');

  console.log('Разделы и создание тем');
  let r = await json('GET', '/forum/sections');
  check('7 разделов и 5 конфессий', r.body.sections.length === 7 && r.body.confessions.length === 5, r.body);
  check('счётчики нулевые', r.body.sections.every(s => s.topicCount === 0));

  r = await json('POST', '/forum/topics', { title: 'Хортица', category: 'prussia', confession: 'mennonites', rubricIds: ['west_prussia', 'conf_mennonites'] });
  check('тема с разделом и конфессией создана', r.status === 201, r.body);
  const prussiaTopic = r.body.topic.id;

  r = await json('POST', '/forum/topics', { title: 'Без конфессии', category: 'volga', rubricIds: ['volga'] });
  check('тема без конфессии создана', r.status === 201 && r.body.topic.confession === null, r.body);
  const volgaTopic = r.body.topic.id;

  r = await json('POST', '/forum/topics', { title: 'Без рубрик', category: 'volga' });
  check('тема без рубрик отклонена', r.status === 400, r.body);
  r = await json('POST', '/forum/topics', { title: 'Плохая рубрика', category: 'volga', rubricIds: ['nowhere'] });
  check('рубрика вне списка отклонена', r.status === 400, r.body);

  r = await json('POST', '/forum/topics', { title: 'Плохой раздел', category: 'south_russia', rubricIds: ['volga'] });
  check('раздел вне списка отклонён', r.status === 400, r.body);

  r = await json('POST', '/forum/topics', { title: 'Без раздела', rubricIds: ['volga'] });
  check('тема без раздела отклонена', r.status === 400, r.body);

  r = await json('POST', '/forum/topics', { title: 'Чужая вера', category: 'volga', confession: 'jedi', rubricIds: ['volga'] });
  check('конфессия вне списка отклонена', r.status === 400, r.body);

  console.log('Рубрики');
  r = await json('GET', '/forum/topics?rubric=west_prussia,conf_mennonites');
  check('фильтр «И»: обе рубрики', r.body.topics.length === 1 && r.body.topics[0].id === prussiaTopic, r.body);
  r = await json('GET', '/forum/topics?rubric=west_prussia&rubric=volga');
  check('фильтр «И»: рубрики разных тем — пусто', r.body.topics.length === 0, r.body);
  r = await json('GET', '/forum/topics?rubric=nowhere');
  check('неизвестная рубрика в фильтре — 400', r.status === 400, r.body);
  r = await json('GET', '/forum/topics?no_rubric=1');
  check('«Без рубрики» — пусто, все темы размечены', r.body.topics.length === 0, r.body);

  console.log('Фильтры');
  r = await json('GET', '/forum/topics?category=prussia');
  check('фильтр по разделу', r.body.topics.length === 1 && r.body.topics[0].id === prussiaTopic, r.body);
  r = await json('GET', '/forum/topics?confession=mennonites');
  check('фильтр по конфессии', r.body.topics.length === 1 && r.body.topics[0].id === prussiaTopic, r.body);
  r = await json('GET', '/forum/topics?category=volga&confession=mennonites');
  check('пересечение фильтров пусто', r.body.topics.length === 0, r.body);
  r = await json('GET', '/forum/topics?category=nowhere');
  check('неизвестный раздел в фильтре — 400', r.status === 400, r.body);
  r = await json('GET', '/forum/topics');
  check('без фильтров — все темы', r.body.topics.length === 2, r.body);

  r = await json('GET', '/forum/sections');
  const prussiaSection = r.body.sections.find(s => s.id === 'prussia');
  check('счётчик раздела вырос', prussiaSection.topicCount === 1, prussiaSection);

  console.log('Просмотры, последний автор, страницы');
  r = await json('GET', `/forum/topics/${volgaTopic}`);
  check('просмотр засчитан', r.body.topic.views_count === 1, r.body.topic.views_count);
  await json('GET', `/forum/topics/${volgaTopic}`);
  r = await json('GET', '/forum/topics?category=volga');
  check('счётчик просмотров виден в списке', r.body.topics[0].views_count === 2, r.body.topics[0]);

  current = ADMIN;
  await json('POST', `/forum/topics/${volgaTopic}/posts`, { body: 'Ответ администратора' });
  current = AUTHOR;
  r = await json('GET', '/forum/topics?category=volga');
  check('автор последнего сообщения в списке', r.body.topics[0].last_author_name === 'Админ', r.body.topics[0]);
  check('время последнего сообщения заполнено', Boolean(r.body.topics[0].last_activity));

  for (let i = 0; i < 26; i++) {
    await json('POST', '/forum/topics', { title: `Тема ${i}`, category: 'saratov', rubricIds: ['volga'] });
  }
  r = await json('GET', '/forum/topics?category=saratov');
  check('по умолчанию 15 тем на страницу', r.body.topics.length === 15 && r.body.page_size === 15, r.body.topics.length);
  check('всего 26 тем и две страницы по умолчанию', r.body.total_count === 26 && r.body.total_pages === 2, { total: r.body.total_count, total_pages: r.body.total_pages });

  r = await json('GET', '/forum/topics?category=saratov&page_size=5');
  check('page_size сужает страницу', r.body.topics.length === 5 && r.body.total_pages === 6, r.body.topics.length);
  r = await json('GET', '/forum/topics?category=saratov&page_size=0');
  check('page_size ниже 1 зажимается до 1', r.body.page_size === 1, r.body.page_size);
  r = await json('GET', '/forum/topics?category=saratov&page_size=999');
  check('page_size выше 50 зажимается до 50', r.body.page_size === 50, r.body.page_size);
  r = await json('GET', '/forum/topics?category=saratov&page=2');
  check('на второй странице остаток тем', r.body.topics.length === 11 && r.body.page === 2, r.body.topics.length);
  r = await json('GET', '/forum/topics?category=saratov&page=99');
  check('страница за пределами — пусто, без ошибки', r.status === 200 && r.body.topics.length === 0, r.body);
  r = await json('GET', '/forum/topics?category=saratov&page=abc');
  check('нечисловая страница трактуется как первая', r.body.page === 1, r.body.page);

  console.log('Сообщения и вложения');
  r = await json('POST', `/forum/topics/${prussiaTopic}/posts`, { body: 'Первое сообщение' });
  check('сообщение создано', r.status === 201, r.body);
  const postId = r.body.post.id;

  let u = await upload(postId, [
    { name: 'foto.png', type: 'image/png', data: PNG },
    { name: 'akte.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4 test') }
  ]);
  check('два файла приняты', u.status === 201 && u.body.attachments.length === 2, u.body);
  const image = u.body.attachments.find(a => a.original_name === 'foto.png');
  const pdf = u.body.attachments.find(a => a.original_name === 'akte.pdf');
  check('у картинки есть миниатюра', image && image.has_thumbnail === true, image);
  check('у pdf миниатюры нет', pdf && pdf.has_thumbnail === false, pdf);

  u = await upload(postId, [{ name: 'arhiv.zip', type: 'application/zip', data: Buffer.from('PK') }]);
  check('zip отклонён', u.status === 400 && u.body.error === 'UNSUPPORTED_FILE_TYPE', u.body);

  u = await upload(postId, [{ name: 'obman.exe', type: 'image/png', data: PNG }]);
  check('верный MIME с чужим расширением отклонён', u.status === 400 && u.body.error === 'UNSUPPORTED_FILE_TYPE', u.body);

  u = await upload(postId, [{ name: 'foto.png', type: 'application/octet-stream', data: PNG }]);
  check('верное расширение с чужим MIME отклонено', u.status === 400 && u.body.error === 'UNSUPPORTED_FILE_TYPE', u.body);

  u = await upload(postId, [{ name: 'big.png', type: 'image/png', data: Buffer.alloc(11 * 1024 * 1024, 1) }]);
  check('файл больше 10 МБ отклонён', u.status === 400 && u.body.error === 'FILE_TOO_LARGE', u.body);

  current = OTHER;
  u = await upload(postId, [{ name: 'chuzhoe.png', type: 'image/png', data: PNG }]);
  check('чужой не приложит файл к чужому сообщению', u.status === 403, u.body);
  current = AUTHOR;

  console.log('Выдача файлов');
  let res = await fetch(`${base}/forum/attachments/${image.id}/file`);
  check('файл отдаётся', res.status === 200);
  check('отдаётся вложением', (res.headers.get('content-disposition') || '').startsWith('attachment;'), res.headers.get('content-disposition'));
  check('nosniff выставлен', res.headers.get('x-content-type-options') === 'nosniff');
  res = await fetch(`${base}/forum/attachments/${image.id}/thumbnail`);
  check('миниатюра отдаётся как webp', res.status === 200 && res.headers.get('content-type').includes('image/webp'));
  res = await fetch(`${base}/forum/attachments/${pdf.id}/thumbnail`);
  check('у pdf миниатюры нет — 404', res.status === 404);

  r = await json('GET', `/forum/topics/${prussiaTopic}`);
  check('вложения приходят с сообщениями', r.body.posts[0].attachments.length === 2, r.body.posts[0].attachments);

  console.log('Права и удаление файлов с диска');
  const paths = (await getDb().query('select storage_path, thumbnail_path from forum_attachments')).rows;
  check('файлы на диске есть', (await Promise.all(paths.map(p => fs.stat(p.storage_path).then(() => true, () => false)))).every(Boolean));

  current = OTHER;
  r = await json('DELETE', `/forum/attachments/${pdf.id}`);
  check('чужой не удалит вложение', r.status === 403, r.body);
  r = await json('DELETE', `/forum/topics/${prussiaTopic}`);
  check('чужой не удалит тему', r.status === 403, r.body);

  current = ADMIN;
  r = await json('DELETE', `/forum/attachments/${pdf.id}`);
  check('администратор удаляет вложение', r.status === 204, r.body);
  const pdfGone = await fs.stat(pdf.storage_path || '').then(() => false, () => true);
  check('файл pdf стёрт с диска', pdfGone);

  current = AUTHOR;
  r = await json('DELETE', `/forum/topics/${prussiaTopic}`);
  check('автор удаляет свою тему', r.status === 204, r.body);
  const left = await Promise.all(paths.map(p => fs.stat(p.storage_path).then(() => true, () => false)));
  check('все файлы темы стёрты с диска', left.every(exists => exists === false), left);
  const rows = (await getDb().query('select count(*)::int as c from forum_attachments')).rows[0];
  check('строк вложений не осталось', rows.c === 0, rows);

  r = await json('GET', '/forum/topics?category=prussia');
  check('удалённой темы больше нет', r.body.total_count === 0, r.body.total_count);
  r = await json('GET', '/forum/topics?category=volga');
  check('соседняя тема на месте', r.body.total_count === 1 && r.body.topics[0].id === volgaTopic, r.body);

  console.log(failures === 0 ? '\nВсе проверки пройдены' : `\nПровалов: ${failures}`);
  server.close();
  await getDb().end();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
