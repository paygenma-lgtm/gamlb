import path from 'node:path';
import fs from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from './db.js';
import { makeThumbnail } from './utils/thumbnail.js';
import {
  FORUM_SECTION_IDS, FORUM_CONFESSION_IDS, isForumSection, isForumConfession
} from './forumSections.js';
import { COLONY_HEADING_IDS, isColonyHeading } from './colonyHeadings.js';

const router = Router();

function isOwnerOrAdmin(row, req) { return row.created_by === req.user.id || row.author_id === req.user.id || req.user.role === 'admin'; }

// ==================== ФОРУМ ====================
// Ось навигации — семь региональных разделов (forumSections.js). Конфессия —
// один необязательный тег на теме, а не отдельный раздел: так тема ищется
// и по региону, и по вере, а структура не дробится.
//
// Вложения хранятся в forum_attachments и лежат в подкаталоге forum внутри
// UPLOAD_DIR. Отдаются только авторизованным пользователям (весь роутер уже под
// requireUser), всегда как загружаемый файл, никогда не инлайном.

const forumUploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads', 'forum');
await fs.mkdir(forumUploadDir, { recursive: true });

// Тип проверяется дважды: по MIME-типу и по расширению. MIME-тип присылает
// браузер, он подделывается; расширение задаёт отправитель, оно тоже
// подделывается. Совпасть должны оба, иначе файл не принимается.
const ALLOWED_ATTACHMENT_TYPES = new Map([
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/png', ['.png']],
  ['application/pdf', ['.pdf']],
  ['application/msword', ['.doc']],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['.docx']]
]);

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_REQUEST = 10;

function attachmentTypeAllowed(mimeType, originalName) {
  const extensions = ALLOWED_ATTACHMENT_TYPES.get(mimeType);
  if (!extensions) return false;
  return extensions.includes(path.extname(originalName || '').toLowerCase());
}

const attachmentUpload = multer({
  dest: forumUploadDir,
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: MAX_ATTACHMENTS_PER_REQUEST },
  fileFilter: (req, file, cb) => {
    if (attachmentTypeAllowed(file.mimetype, file.originalname)) return cb(null, true);
    cb(new Error('UNSUPPORTED_FILE_TYPE'));
  }
});

// Ошибки загрузки возникают в middleware, до обработчика маршрута, и по
// умолчанию ушли бы в общий обработчик ошибок как 500. Здесь они превращаются
// в осмысленные коды, которые клиент показывает человеку.
function uploadAttachments(req, res, next) {
  attachmentUpload.array('files', MAX_ATTACHMENTS_PER_REQUEST)(req, res, err => {
    if (!err) return next();
    if (err.message === 'UNSUPPORTED_FILE_TYPE') return res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'FILE_TOO_LARGE' });
    if (err.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: 'TOO_MANY_FILES' });
    return next(err);
  });
}

/** Удаляет с диска оригиналы и миниатюры. Ошибки глушатся: файла может уже не быть. */
async function removeAttachmentFiles(rows) {
  for (const row of rows) {
    if (row.storage_path) await fs.rm(row.storage_path, { force: true }).catch(() => {});
    if (row.thumbnail_path) await fs.rm(row.thumbnail_path, { force: true }).catch(() => {});
  }
}

const topicSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(FORUM_SECTION_IDS),
  confession: z.enum(FORUM_CONFESSION_IDS).nullable().optional(),
  // Село подразумевает свою колонию — при заданном settlementId заголовок
  // выводится из него на сервере, а не принимается отдельно от клиента,
  // чтобы связка село/заголовок не разъехалась при подделанном запросе.
  settlementId: z.string().trim().min(1).nullable().optional(),
  colonyHeadingId: z.enum(COLONY_HEADING_IDS).nullable().optional()
});
const postSchema = z.object({ body: z.string().trim().min(1).max(4000) });

// Разделы со счётчиками тем. Разделы отдаются все, включая пустые: список
// разделов — это навигация, он не должен меняться от наличия тем.
router.get('/forum/sections', async (req, res, next) => {
  try {
    const counts = (await getDb().query(
      'select category, count(*)::int as topic_count from forum_topics group by category'
    )).rows;
    const byCategory = new Map(counts.map(row => [row.category, row.topic_count]));

    const confessionCounts = (await getDb().query(
      'select confession, count(*)::int as topic_count from forum_topics where confession is not null group by confession'
    )).rows;
    const byConfession = new Map(confessionCounts.map(row => [row.confession, row.topic_count]));

    // Отдаются только идентификаторы: названия и описания живут в словарях
    // переводов на клиенте, как и весь остальной текст интерфейса.
    res.json({
      sections: FORUM_SECTION_IDS.map(id => ({ id, topicCount: byCategory.get(id) || 0 })),
      confessions: FORUM_CONFESSION_IDS.map(id => ({ id, topicCount: byConfession.get(id) || 0 }))
    });
  } catch (e) { next(e); }
});

// Значение по умолчанию и границы для page_size: 15 — верхняя граница
// согласованного диапазона 10–15; потолок 50 не даёт клиенту запросить
// страницу, которая по факту вернёт весь форум одним запросом.
const DEFAULT_TOPICS_PAGE_SIZE = 15;
const MAX_TOPICS_PAGE_SIZE = 50;

// Список тем. Фильтры, страница и её размер необязательные: без них
// отдаётся первая страница по DEFAULT_TOPICS_PAGE_SIZE тем.
router.get('/forum/topics', async (req, res, next) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const confession = typeof req.query.confession === 'string' ? req.query.confession : '';
    const heading = typeof req.query.heading === 'string' ? req.query.heading : '';
    const mother = typeof req.query.mother === 'string' ? req.query.mother : '';
    const settlement = typeof req.query.settlement === 'string' ? req.query.settlement : '';
    if (category && !isForumSection(category)) return res.status(400).json({ error: 'UNKNOWN_SECTION' });
    if (confession && !isForumConfession(confession)) return res.status(400).json({ error: 'UNKNOWN_CONFESSION' });
    if (heading && !isColonyHeading(heading)) return res.status(400).json({ error: 'UNKNOWN_HEADING' });
    if (mother) {
      const motherRow = (await getDb().query('select id from forum_mother_colonies where id=$1', [mother])).rows[0];
      if (!motherRow) return res.status(400).json({ error: 'UNKNOWN_MOTHER_COLONY' });
    }

    const requestedPage = Number.parseInt(req.query.page, 10);
    const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const requestedPageSize = Number.parseInt(req.query.page_size, 10);
    const pageSize = Number.isFinite(requestedPageSize)
      ? Math.min(Math.max(requestedPageSize, 1), MAX_TOPICS_PAGE_SIZE)
      : DEFAULT_TOPICS_PAGE_SIZE;

    // Условия собираются позиционно, значения уходят параметрами запроса:
    // подстановки строк в SQL здесь нет.
    const conditions = [];
    const values = [];
    if (category) { values.push(category); conditions.push(`t.category = $${values.length}`); }
    if (confession) { values.push(confession); conditions.push(`t.confession = $${values.length}`); }
    // Три уровня одного фильтра — село у'же материнской колонии, та у'же
    // заголовка, поэтому если задано несколько, побеждает самый узкий: иначе
    // тема с точным селом не найдётся под более широким условием заголовка.
    // Фильтр по колонии смотрит на settlement_id темы через её материнскую
    // колонию: тема, привязанная только к заголовку (без конкретного села),
    // под фильтром колонии не найдётся — у неё для этого нет данных.
    if (settlement) { values.push(settlement); conditions.push(`t.settlement_id = $${values.length}`); }
    else if (mother) {
      values.push(mother);
      conditions.push(`t.settlement_id in (select id from forum_settlements where mother_colony_id = $${values.length})`);
    } else if (heading) { values.push(heading); conditions.push(`t.colony_heading_id = $${values.length}`); }
    const where = conditions.length > 0 ? 'where ' + conditions.join(' and ') : '';

    const total = (await getDb().query(
      `select count(*)::int as total from forum_topics t ${where}`, values
    )).rows[0].total;

    // Автор и время последнего сообщения берутся боковым подзапросом на строку,
    // а не ещё одним соединением: соединение с forum_posts уже есть ради
    // счётчика ответов, и второе размножило бы строки до группировки.
    const paged = values.concat([pageSize, (page - 1) * pageSize]);
    const { rows } = await getDb().query(
      `select t.*, u.name as created_by_name, count(p.id)::int as post_count,
              last_post.created_at as last_activity, last_post.author_name as last_author_name
       from forum_topics t
       left join users u on u.id = t.created_by
       left join forum_posts p on p.topic_id = t.id
       left join lateral (
         select lp.created_at, lu.name as author_name
           from forum_posts lp left join users lu on lu.id = lp.author_id
          where lp.topic_id = t.id
          order by lp.created_at desc limit 1
       ) last_post on true
       ${where}
       group by t.id, u.name, last_post.created_at, last_post.author_name
       order by coalesce(last_post.created_at, t.created_at) desc
       limit $${values.length + 1} offset $${values.length + 2}`,
      paged
    );
    res.json({
      topics: rows,
      total_count: total,
      page,
      page_size: pageSize,
      total_pages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (e) { next(e); }
});

router.post('/forum/topics', async (req, res, next) => {
  try {
    const d = topicSchema.parse(req.body);
    let settlementId = null;
    let colonyHeadingId = d.colonyHeadingId || null;
    if (d.settlementId) {
      // Заголовок выводится через два соединения от села, а не берётся
      // из тела запроса: иначе клиент мог бы прислать село одной колонии
      // с заголовком другой, и фильтр по заголовку перестал бы находить тему.
      const settlement = (await getDb().query(
        `select s.id, m.heading_id from forum_settlements s
           join forum_mother_colonies m on m.id = s.mother_colony_id
          where s.id = $1`,
        [d.settlementId]
      )).rows[0];
      if (!settlement) return res.status(400).json({ error: 'UNKNOWN_SETTLEMENT' });
      settlementId = settlement.id;
      colonyHeadingId = settlement.heading_id;
    }
    const { rows } = await getDb().query(
      `insert into forum_topics (title, category, confession, created_by, settlement_id, colony_heading_id)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [d.title, d.category, d.confession || null, req.user.id, settlementId, colonyHeadingId]
    );
    // Счётчик тем на заголовок в кэше дерева устарел — новая тема могла его
    // изменить; следующий GET /forum/colonies пересчитает заново.
    if (colonyHeadingId) colonyTreeCache = null;
    res.status(201).json({ topic: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.get('/forum/topics/:topicId', async (req, res, next) => {
  try {
    // Просмотр засчитывается тем же запросом, что и чтение темы: отдельный
    // маршрут клиент мог бы не вызвать. Уникальность читателей не проверяется —
    // счётчик показывает обращения к теме, как в форумах на phpBB.
    const topic = (await getDb().query(
      `update forum_topics set views_count = views_count + 1 where id = $1
       returning *, (select name from users where id = forum_topics.created_by) as created_by_name`,
      [req.params.topicId]
    )).rows[0];
    if (!topic) return res.status(404).json({ error: 'TOPIC_NOT_FOUND' });
    // Вложения собираются одним запросом вместе с сообщениями: отдельный
    // запрос на каждое сообщение дал бы N+1 обращений к базе.
    const posts = (await getDb().query(
      `select p.*, u.name as author_name,
              coalesce(
                (select json_agg(json_build_object(
                          'id', a.id,
                          'original_name', a.original_name,
                          'mime_type', a.mime_type,
                          'size_bytes', a.size_bytes,
                          'has_thumbnail', a.thumbnail_path is not null,
                          'uploaded_by', a.uploaded_by,
                          'created_at', a.created_at)
                        order by a.created_at)
                 from forum_attachments a where a.post_id = p.id),
                '[]'::json) as attachments
         from forum_posts p
         left join users u on u.id = p.author_id
        where p.topic_id = $1 order by p.created_at asc`,
      [req.params.topicId]
    )).rows;
    res.json({ topic, posts });
  } catch (e) { next(e); }
});

router.post('/forum/topics/:topicId/posts', async (req, res, next) => {
  try {
    const topic = (await getDb().query('select id from forum_topics where id=$1', [req.params.topicId])).rows[0];
    if (!topic) return res.status(404).json({ error: 'TOPIC_NOT_FOUND' });
    const d = postSchema.parse(req.body);
    const { rows } = await getDb().query(
      'insert into forum_posts (topic_id, author_id, body) values ($1,$2,$3) returning *',
      [req.params.topicId, req.user.id, d.body]
    );
    res.status(201).json({ post: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.delete('/forum/topics/:topicId', async (req, res, next) => {
  try {
    const topic = (await getDb().query('select * from forum_topics where id=$1', [req.params.topicId])).rows[0];
    if (!topic) return res.status(404).json({ error: 'TOPIC_NOT_FOUND' });
    if (!isOwnerOrAdmin(topic, req)) return res.status(403).json({ error: 'FORBIDDEN' });
    if (topic.colony_heading_id) colonyTreeCache = null;
    // Каскад базы уносит сообщения и строки вложений, но не файлы на диске:
    // пути собираются до удаления, файлы стираются после.
    const files = (await getDb().query(
      `select a.storage_path, a.thumbnail_path
         from forum_attachments a
         join forum_posts p on p.id = a.post_id
        where p.topic_id = $1`,
      [req.params.topicId]
    )).rows;
    await getDb().query('delete from forum_topics where id=$1', [req.params.topicId]);
    await removeAttachmentFiles(files);
    res.status(204).end();
  } catch (e) { next(e); }
});

router.delete('/forum/posts/:postId', async (req, res, next) => {
  try {
    const post = (await getDb().query('select * from forum_posts where id=$1', [req.params.postId])).rows[0];
    if (!post) return res.status(404).json({ error: 'POST_NOT_FOUND' });
    if (!isOwnerOrAdmin(post, req)) return res.status(403).json({ error: 'FORBIDDEN' });
    const files = (await getDb().query(
      'select storage_path, thumbnail_path from forum_attachments where post_id=$1',
      [req.params.postId]
    )).rows;
    await getDb().query('delete from forum_posts where id=$1', [req.params.postId]);
    await removeAttachmentFiles(files);
    res.status(204).end();
  } catch (e) { next(e); }
});

// ==================== ВЛОЖЕНИЯ ФОРУМА ====================

// Файлы прикладываются к уже созданному сообщению: сначала сообщение, потом
// вложения к нему. Так вложение никогда не остаётся без родителя, а повторная
// отправка того же файла не создаёт второе сообщение.
router.post('/forum/posts/:postId/attachments', uploadAttachments, async (req, res, next) => {
  const files = Array.isArray(req.files) ? req.files : [];
  try {
    const post = (await getDb().query('select * from forum_posts where id=$1', [req.params.postId])).rows[0];
    if (!post) { await removeAttachmentFiles(files.map(f => ({ storage_path: f.path }))); return res.status(404).json({ error: 'POST_NOT_FOUND' }); }
    if (!isOwnerOrAdmin(post, req)) { await removeAttachmentFiles(files.map(f => ({ storage_path: f.path }))); return res.status(403).json({ error: 'FORBIDDEN' }); }
    if (files.length === 0) return res.status(400).json({ error: 'FILE_REQUIRED' });

    const saved = [];
    for (const file of files) {
      const thumbnailPath = await makeThumbnail(file.path, file.mimetype, 'forum');
      const { rows } = await getDb().query(
        `insert into forum_attachments
           (post_id, uploaded_by, original_name, stored_name, mime_type, size_bytes, storage_path, thumbnail_path)
         values ($1,$2,$3,$4,$5,$6,$7,$8)
         returning id, post_id, uploaded_by, original_name, mime_type, size_bytes,
                   (thumbnail_path is not null) as has_thumbnail, created_at`,
        [req.params.postId, req.user.id, file.originalname, file.filename,
          file.mimetype, file.size, file.path, thumbnailPath]
      );
      saved.push(rows[0]);
    }
    res.status(201).json({ attachments: saved });
  } catch (e) {
    await removeAttachmentFiles(files.map(f => ({ storage_path: f.path })));
    next(e);
  }
});

// Отдача файла. Всегда вложением и с запретом угадывания типа: раздел общий,
// файлы чужие, и открытие такого файла в самой вкладке было бы каналом XSS.
router.get('/forum/attachments/:attachmentId/file', async (req, res, next) => {
  try {
    const { rows } = await getDb().query('select * from forum_attachments where id=$1', [req.params.attachmentId]);
    if (!rows[0]) return res.status(404).json({ error: 'ATTACHMENT_NOT_FOUND' });
    const attachment = rows[0];
    res.type(attachment.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'attachment; filename="' + encodeURIComponent(attachment.original_name) + '"');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(path.resolve(attachment.storage_path));
  } catch (e) { next(e); }
});

// Миниатюра изображения для ленты сообщений. У документов её нет — 404,
// клиент показывает значок файла вместо картинки.
router.get('/forum/attachments/:attachmentId/thumbnail', async (req, res, next) => {
  try {
    const { rows } = await getDb().query('select * from forum_attachments where id=$1', [req.params.attachmentId]);
    if (!rows[0]) return res.status(404).json({ error: 'ATTACHMENT_NOT_FOUND' });
    const attachment = rows[0];
    if (!attachment.thumbnail_path) return res.status(404).json({ error: 'THUMBNAIL_NOT_FOUND' });
    res.type('image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(path.resolve(attachment.thumbnail_path));
  } catch (e) { next(e); }
});

router.delete('/forum/attachments/:attachmentId', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select a.*, p.author_id as post_author_id
         from forum_attachments a join forum_posts p on p.id = a.post_id
        where a.id = $1`,
      [req.params.attachmentId]);
    if (!rows[0]) return res.status(404).json({ error: 'ATTACHMENT_NOT_FOUND' });
    const attachment = rows[0];
    // Правило то же, что у тем и сообщений: свои файлы удаляет автор,
    // любые — администратор. Автор вложения и автор сообщения совпадают,
    // кроме случая, когда файл добавил администратор.
    const isAuthor = attachment.uploaded_by === req.user.id || attachment.post_author_id === req.user.id;
    if (!isAuthor && req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    await getDb().query('delete from forum_attachments where id=$1', [req.params.attachmentId]);
    await removeAttachmentFiles([attachment]);
    res.status(204).end();
  } catch (e) { next(e); }
});

// ==================== МЕНЮ КОЛОНИЙ ====================
// Трёхуровневая справочная структура: заголовок → материнская колония → село.
// Отдельная от FORUM_SECTIONS ось — та распределяет обсуждения по регионам
// расселения, эта каталогизирует сами колонии для генеалогического поиска.
// Дерево читается на каждое открытие фильтра, но данные почти не меняются
// (573 строки, растут только через модерируемые предложения), поэтому кэш
// в процессе оправдан: не гонять на каждый запрос три соединения.
let colonyTreeCache = null;

async function loadColonyTree() {
  if (colonyTreeCache) return colonyTreeCache;
  const headings = (await getDb().query(
    'select id, display_order, period_year, period_note from forum_colony_headings order by display_order'
  )).rows;
  const mothers = (await getDb().query(
    'select id, heading_id, name from forum_mother_colonies order by name'
  )).rows;
  const settlements = (await getDb().query(
    `select id, mother_colony_id, name_de, name_ru, founded_year, status
       from forum_settlements order by coalesce(name_de, name_ru)`
  )).rows;
  // Тема попадает в счётчик заголовка, даже если привязана к конкретному
  // селу, а не к заголовку напрямую: colony_heading_id заполняется в обоих
  // случаях (см. POST /forum/topics), так что один group by покрывает и то,
  // и другое без объединения с forum_settlements.
  const topicCounts = (await getDb().query(
    `select colony_heading_id, count(*)::int as topic_count
       from forum_topics where colony_heading_id is not null group by colony_heading_id`
  )).rows;

  const settlementsByMother = new Map();
  for (const s of settlements) {
    if (!settlementsByMother.has(s.mother_colony_id)) settlementsByMother.set(s.mother_colony_id, []);
    settlementsByMother.get(s.mother_colony_id).push(s);
  }
  const mothersByHeading = new Map();
  for (const m of mothers) {
    const withSettlements = { ...m, settlements: settlementsByMother.get(m.id) || [] };
    if (!mothersByHeading.has(m.heading_id)) mothersByHeading.set(m.heading_id, []);
    mothersByHeading.get(m.heading_id).push(withSettlements);
  }
  const topicCountByHeading = new Map(topicCounts.map(row => [row.colony_heading_id, row.topic_count]));
  colonyTreeCache = headings.map(h => ({
    ...h,
    topicCount: topicCountByHeading.get(h.id) || 0,
    motherColonies: mothersByHeading.get(h.id) || []
  }));
  return colonyTreeCache;
}

router.get('/forum/colonies', async (req, res, next) => {
  try {
    res.json({ headings: await loadColonyTree() });
  } catch (e) { next(e); }
});

const suggestionSchema = z.object({
  motherColonyId: z.string().trim().min(1),
  nameDe: z.string().trim().max(200).optional(),
  nameRu: z.string().trim().max(200).optional(),
  foundedYear: z.number().int().min(1500).max(2100).optional(),
  note: z.string().trim().max(1000).optional()
}).refine(d => Boolean(d.nameDe) || Boolean(d.nameRu), { message: 'NAME_REQUIRED' });

// Предложить населённый пункт, отсутствующий в справочнике. Ссылка на
// материнскую колонию обязательна: предложение вне контекста колонии
// невозможно проверить и некуда будет поместить при принятии.
router.post('/forum/colony-suggestions', async (req, res, next) => {
  try {
    const d = suggestionSchema.parse(req.body);
    const mother = (await getDb().query('select id from forum_mother_colonies where id=$1', [d.motherColonyId])).rows[0];
    if (!mother) return res.status(400).json({ error: 'UNKNOWN_MOTHER_COLONY' });
    const { rows } = await getDb().query(
      `insert into forum_settlement_suggestions (mother_colony_id, proposed_by, name_de, name_ru, founded_year, note)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [d.motherColonyId, req.user.id, d.nameDe || null, d.nameRu || null, d.foundedYear || null, d.note || null]
    );
    res.status(201).json({ suggestion: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

// Свои предложения видит любой пользователь (проверить, что стало с
// отправленным); все предложения на рассмотрении — только админ, это и есть
// очередь модерации.
router.get('/forum/colony-suggestions', async (req, res, next) => {
  try {
    const mineOnly = req.query.mine === '1';
    if (!mineOnly && req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const conditions = [];
    const values = [];
    if (mineOnly) { values.push(req.user.id); conditions.push(`s.proposed_by = $${values.length}`); }
    else { conditions.push(`s.status = 'pending'`); }
    const { rows } = await getDb().query(
      `select s.*, u.name as proposed_by_name, m.name as mother_colony_name, m.heading_id
         from forum_settlement_suggestions s
         left join users u on u.id = s.proposed_by
         left join forum_mother_colonies m on m.id = s.mother_colony_id
        where ${conditions.join(' and ')}
        order by s.created_at desc`,
      values
    );
    res.json({ suggestions: rows });
  } catch (e) { next(e); }
});

// Принятие переносит предложение в основной справочник тем же движением,
// что модерация постов: только админ, необратимо, одним запросом на решение.
router.post('/forum/colony-suggestions/:suggestionId/accept', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const suggestion = (await getDb().query(
      `select * from forum_settlement_suggestions where id=$1 and status='pending'`,
      [req.params.suggestionId]
    )).rows[0];
    if (!suggestion) return res.status(404).json({ error: 'SUGGESTION_NOT_FOUND' });
    const settlementId = 'st_sugg_' + suggestion.id;
    await getDb().query(
      `insert into forum_settlements (id, mother_colony_id, name_de, name_ru, founded_year, status)
       values ($1,$2,$3,$4,$5,'confirmed')`,
      [settlementId, suggestion.mother_colony_id, suggestion.name_de, suggestion.name_ru, suggestion.founded_year]
    );
    await getDb().query(
      `update forum_settlement_suggestions set status='accepted', reviewed_by=$1, reviewed_at=now() where id=$2`,
      [req.user.id, req.params.suggestionId]
    );
    colonyTreeCache = null; // справочник изменился — следующий запрос перечитает его из базы
    res.status(200).json({ settlementId });
  } catch (e) { next(e); }
});

router.post('/forum/colony-suggestions/:suggestionId/reject', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const { rowCount } = await getDb().query(
      `update forum_settlement_suggestions set status='rejected', reviewed_by=$1, reviewed_at=now()
       where id=$2 and status='pending'`,
      [req.user.id, req.params.suggestionId]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'SUGGESTION_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// ==================== БЛОГ ====================
// Публикация — только администраторы; чтение — все авторизованные пользователи.
const blogSchema = z.object({ title: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(20000), published: z.boolean().optional() });

router.get('/blog', async (req, res, next) => {
  try {
    const onlyPublished = req.user.role !== 'admin';
    const { rows } = await getDb().query(
      `select b.*, u.name as author_name from blog_posts b left join users u on u.id = b.author_id
       ${onlyPublished ? 'where b.published = true' : ''} order by b.created_at desc`
    );
    res.json({ posts: rows });
  } catch (e) { next(e); }
});

router.get('/blog/:postId', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select b.*, u.name as author_name from blog_posts b left join users u on u.id = b.author_id where b.id = $1`,
      [req.params.postId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'POST_NOT_FOUND' });
    if (!rows[0].published && req.user.role !== 'admin') return res.status(404).json({ error: 'POST_NOT_FOUND' });
    res.json({ post: rows[0] });
  } catch (e) { next(e); }
});

router.post('/blog', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const d = blogSchema.parse(req.body);
    const { rows } = await getDb().query(
      'insert into blog_posts (title, body, author_id, published) values ($1,$2,$3,$4) returning *',
      [d.title, d.body, req.user.id, d.published !== false]
    );
    res.status(201).json({ post: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.patch('/blog/:postId', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const d = blogSchema.partial().parse(req.body);
    const { rows } = await getDb().query(
      'update blog_posts set title=coalesce($1,title), body=coalesce($2,body), published=coalesce($3,published) where id=$4 returning *',
      [d.title, d.body, d.published, req.params.postId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'POST_NOT_FOUND' });
    res.json({ post: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.delete('/blog/:postId', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'FORBIDDEN' });
    const { rowCount } = await getDb().query('delete from blog_posts where id=$1', [req.params.postId]);
    if (!rowCount) return res.status(404).json({ error: 'POST_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// ==================== СОБЫТИЯ ====================
const eventSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  eventDate: z.string().trim().max(20).optional(),
  location: z.string().trim().max(300).optional(),
  url: z.string().trim().max(500).url().optional().or(z.literal(''))
});

router.get('/events', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select e.*, u.name as created_by_name from community_events e left join users u on u.id = e.created_by order by e.event_date asc nulls last, e.created_at desc`
    );
    res.json({ events: rows });
  } catch (e) { next(e); }
});

router.post('/events', async (req, res, next) => {
  try {
    const d = eventSchema.parse(req.body);
    const { rows } = await getDb().query(
      'insert into community_events (title, description, event_date, location, url, created_by) values ($1,$2,$3,$4,$5,$6) returning *',
      [d.title, d.description || null, d.eventDate || null, d.location || null, d.url || null, req.user.id]
    );
    res.status(201).json({ event: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.delete('/events/:eventId', async (req, res, next) => {
  try {
    const event = (await getDb().query('select * from community_events where id=$1', [req.params.eventId])).rows[0];
    if (!event) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
    if (!isOwnerOrAdmin(event, req)) return res.status(403).json({ error: 'FORBIDDEN' });
    await getDb().query('delete from community_events where id=$1', [req.params.eventId]);
    res.status(204).end();
  } catch (e) { next(e); }
});

// ==================== ЭКСПЕРТЫ ====================
const expertSchema = z.object({
  name: z.string().trim().min(1).max(150),
  specialization: z.string().trim().max(300).optional(),
  region: z.string().trim().max(200).optional(),
  bio: z.string().trim().max(2000).optional(),
  contactEmail: z.string().trim().email().max(254).optional().or(z.literal('')),
  contactUrl: z.string().trim().max(500).url().optional().or(z.literal(''))
});

router.get('/experts', async (req, res, next) => {
  try {
    const { rows } = await getDb().query('select * from experts order by created_at desc');
    res.json({ experts: rows });
  } catch (e) { next(e); }
});

router.post('/experts', async (req, res, next) => {
  try {
    const d = expertSchema.parse(req.body);
    const { rows } = await getDb().query(
      'insert into experts (name, specialization, region, bio, contact_email, contact_url, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning *',
      [d.name, d.specialization || null, d.region || null, d.bio || null, d.contactEmail || null, d.contactUrl || null, req.user.id]
    );
    res.status(201).json({ expert: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' }); next(e); }
});

router.delete('/experts/:expertId', async (req, res, next) => {
  try {
    const expert = (await getDb().query('select * from experts where id=$1', [req.params.expertId])).rows[0];
    if (!expert) return res.status(404).json({ error: 'EXPERT_NOT_FOUND' });
    if (!isOwnerOrAdmin(expert, req)) return res.status(403).json({ error: 'FORBIDDEN' });
    await getDb().query('delete from experts where id=$1', [req.params.expertId]);
    res.status(204).end();
  } catch (e) { next(e); }
});

export default router;
