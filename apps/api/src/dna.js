import path from 'node:path';
import fs from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from './db.js';
import { inspectRawDnaFile } from './dnaFile.js';
import { enqueueProfileMatching } from './dnaQueue.js';
import { relationKeyBetween } from './treeTools.js';
import { assertPersonsInTree } from './treeScope.js';
import { hiddenFromStrangers, privateDisplayName } from './privacy.js';

const router = Router();
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');
await fs.mkdir(uploadDir, { recursive: true });
// Сырые файлы тестов (raw data от 23andMe/AncestryDNA/MyHeritage) обычно .txt/.csv/.zip —
// без ограничения по mime-типу, как у импорта GEDCOM.
const dnaUpload = multer({ dest: uploadDir, limits: { fileSize: 50 * 1024 * 1024 } });

function treeId(req) { return req.params.treeId; }
async function assertTree(ownerId, id) { const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]); if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; } return rows[0]; }

const profileSchema = z.object({
  personId: z.string().uuid().optional(),
  testingCompany: z.string().trim().min(1).max(120),
  kitReference: z.string().trim().max(120).optional(),
  testedAt: z.string().trim().max(20).optional(),
  yHaplogroup: z.string().trim().max(60).optional(),
  shareForMatching: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional()
});
// Обновление набора: все поля необязательны, меняется только присланное.
const profilePatchSchema = profileSchema.partial();
const matchSchema = z.object({
  matchedName: z.string().trim().min(1).max(200),
  estimatedRelationship: z.string().trim().max(120).optional(),
  sharedCm: z.coerce.number().min(0).max(10000).optional(),
  sharedSegments: z.coerce.number().int().min(0).max(200).optional(),
  notes: z.string().trim().max(1000).optional()
});

router.get('/trees/:treeId/dna/profiles', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select d.*, n.given_name, n.surname, count(m.id)::int as match_count
       from dna_profiles d
       left join persons p on p.id = d.person_id and p.deleted_at is null
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join dna_matches m on m.profile_id = d.id
       where d.tree_id = $1 group by d.id, n.given_name, n.surname order by d.created_at desc`,
      [treeId(req)]
    );
    res.json({ profiles: rows });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/dna/profiles', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = profileSchema.parse(req.body);
    await assertPersonsInTree(treeId(req), [d.personId]);
    const { rows } = await getDb().query(
      `insert into dna_profiles (tree_id, person_id, testing_company, kit_reference, tested_at, y_haplogroup, notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [treeId(req), d.personId || null, d.testingCompany, d.kitReference || null, d.testedAt || null, d.yHaplogroup || null, d.notes || null, req.user.id]
    );
    res.status(201).json({ profile: { ...rows[0], match_count: 0 } });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Загрузка сырого файла теста (raw data) — переиспользует общую таблицу documents,
// скачивание идёт через уже существующий общий эндпоинт /trees/:treeId/documents/:id/file.
router.post('/trees/:treeId/dna/profiles/:profileId/file', dnaUpload.single('file'), async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
    const profile = (await getDb().query('select * from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!profile) { await fs.rm(req.file.path, { force: true }).catch(() => {}); return res.status(404).json({ error: 'PROFILE_NOT_FOUND' }); }
    const { rows } = await getDb().query(
      `insert into documents(tree_id,person_id,original_name,stored_name,mime_type,size_bytes,storage_path)
       values($1,$2,$3,$4,$5,$6,$7) returning id`,
      [treeId(req), profile.person_id, req.file.originalname, req.file.filename, req.file.mimetype || 'application/octet-stream', req.file.size, req.file.path]
    );
    await getDb().query('update dna_profiles set raw_file_document_id=$1 where id=$2', [rows[0].id, req.params.profileId]);

    // Первый этап конвейера: распаковать (zip/rar/gz), определить формат,
    // посчитать маркеры Y-хромосомы. Ошибка разбора не должна терять сам файл —
    // он уже сохранён, поэтому статус пишем и в неудачном случае.
    let report = null;
    try {
      report = await inspectRawDnaFile(req.file.path);
    } catch (err) {
      report = { status: err.message === 'RAR_UNSUPPORTED' ? 'RAR_UNSUPPORTED' : 'PARSE_FAILED', vendor: null, totalSnps: null, ySnps: null, yCalled: null };
    }
    await getDb().query(
      `update dna_profiles set raw_vendor=$1, raw_status=$2, raw_snp_count=$3, raw_y_snp_count=$4, raw_y_called_count=$5, raw_analyzed_at=now() where id=$6`,
      [report.vendor || null, report.status, report.totalSnps ?? null, report.ySnps ?? null, report.yCalled ?? null, req.params.profileId]
    );
    // Разбор в нормализованный вид и сравнение с другими тестами идут фоном:
    // ответ на загрузку не должен ждать минуты расчёта.
    enqueueProfileMatching(req.params.profileId);
    res.status(201).json({ documentId: rows[0].id, report });
  } catch (e) { if (req.file) await fs.rm(req.file.path, { force: true }).catch(() => {}); next(e); }
});

// Повторный разбор уже загруженного файла (например, после доработки парсера).
router.post('/trees/:treeId/dna/profiles/:profileId/analyze', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select d.storage_path from dna_profiles p
       join documents d on d.id = p.raw_file_document_id
       where p.id=$1 and p.tree_id=$2`,
      [req.params.profileId, treeId(req)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'RAW_FILE_NOT_FOUND' });
    let report;
    try {
      report = await inspectRawDnaFile(rows[0].storage_path);
    } catch (err) {
      report = { status: err.message === 'RAR_UNSUPPORTED' ? 'RAR_UNSUPPORTED' : 'PARSE_FAILED', vendor: null, totalSnps: null, ySnps: null, yCalled: null };
    }
    await getDb().query(
      `update dna_profiles set raw_vendor=$1, raw_status=$2, raw_snp_count=$3, raw_y_snp_count=$4, raw_y_called_count=$5, raw_analyzed_at=now() where id=$6`,
      [report.vendor || null, report.status, report.totalSnps ?? null, report.ySnps ?? null, report.yCalled ?? null, req.params.profileId]
    );
    res.json({ report });
  } catch (e) { next(e); }
});

// Частичное обновление набора (в т.ч. ввод Y-гаплогруппы по отчёту лаборатории).
router.patch('/trees/:treeId/dna/profiles/:profileId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = profilePatchSchema.parse(req.body);
    await assertPersonsInTree(treeId(req), [d.personId]);
    const cols = { person_id: 'personId', testing_company: 'testingCompany', kit_reference: 'kitReference', tested_at: 'testedAt', y_haplogroup: 'yHaplogroup', notes: 'notes', share_for_matching: 'shareForMatching' };
    const sets = [];
    const values = [];
    for (const [col, key] of Object.entries(cols)) {
      if (d[key] === undefined) continue;
      values.push(d[key] === '' ? null : d[key]);
      sets.push(col + '=$' + values.length);
    }
    if (!sets.length) return res.status(400).json({ error: 'NOTHING_TO_UPDATE' });
    values.push(req.params.profileId, treeId(req));
    const { rows } = await getDb().query(
      `update dna_profiles set ${sets.join(', ')} where id=$${values.length - 1} and tree_id=$${values.length} returning *`,
      values
    );
    if (!rows[0]) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    // Пересчитываем при любом изменении набора: привязали человека, включили
    // обратно сравнение — совпадения должны обновиться сами.
    if (rows[0].share_for_matching !== false && rows[0].raw_file_document_id) enqueueProfileMatching(rows[0].id);
    res.json({ profile: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Ручной перезапуск сравнения для набора.
router.post('/trees/:treeId/dna/profiles/:profileId/rematch', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const profile = (await getDb().query('select * from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (!profile.raw_file_document_id) return res.status(400).json({ error: 'NO_RAW_FILE' });
    if (profile.share_for_matching === false) return res.status(400).json({ error: 'MATCHING_NOT_ENABLED' });
    enqueueProfileMatching(profile.id);
    res.status(202).json({ queued: true });
  } catch (e) { next(e); }
});

router.delete('/trees/:treeId/dna/profiles/:profileId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rowCount } = await getDb().query('delete from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)]);
    if (!rowCount) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// Возрастная вилка по дате рождения: точный возраст живого человека —
// лишняя подробность о другом пользователе, поэтому округляем до десятилетия.
function ageRange(birthDate, deathDate) {
  if (!birthDate || deathDate) return null;
  const str = String(birthDate);
  let year = null;
  let m = str.match(/(\d{4})-\d{2}-\d{2}/); if (m) year = Number(m[1]);
  if (year === null) { m = str.match(/\d{2}\.\d{2}\.(\d{4})/); if (m) year = Number(m[1]); }
  if (year === null) { m = str.match(/\b(\d{4})\b/); if (m) year = Number(m[1]); }
  if (!year) return null;
  const age = new Date().getFullYear() - year;
  if (age < 0 || age > 120) return null;
  const from = Math.floor(age / 10) * 10;
  return { from, to: from + 9 };
}

router.get('/trees/:treeId/dna/profiles/:profileId/matches', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const owns = (await getDb().query('select id from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!owns) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    // К каждому совпадению подтягиваем сведения о человеке с другой стороны:
    // имя, даты, фото и древо. Так карточка показывает возраст, отметку
    // «есть в вашем древе» и общие фамилии — как на карточке MyHeritage.
    const { rows } = await getDb().query(
      `select m.*,
              mp.tree_id     as matched_tree_id,
              mp.person_id   as matched_person_id,
              t.name         as matched_tree_name,
              u.name         as matched_owner_name,
              n.given_name   as matched_given_name,
              n.surname      as matched_surname,
              b.date_original as matched_birth_date,
              d.date_original as matched_death_date,
              p2.avatar_document_id as matched_avatar_id,
              p2.living_status  as matched_living_status,
              p2.privacy_status as matched_privacy_status
       from dna_matches m
       left join dna_profiles mp on mp.id = m.matched_profile_id
       left join trees t on t.id = mp.tree_id
       left join users u on u.id = t.owner_id
       left join persons p2 on p2.id = mp.person_id and p2.deleted_at is null
       left join person_names n on n.person_id = p2.id and n.is_primary = true
       left join events b on b.person_id = p2.id and b.event_type = 'birth'
       left join events d on d.person_id = p2.id and d.event_type = 'death'
       where m.profile_id = $1
       order by m.shared_cm desc nulls last, m.created_at desc`,
      [req.params.profileId]
    );

    // Человек, к которому привязан наш собственный набор: от него считается родство.
    const ownerPersonId = (await getDb().query(
      'select person_id from dna_profiles where id=$1', [req.params.profileId]
    )).rows[0]?.person_id || null;

    // Фамилии своего древа — для пересечения с фамилиями чужого.
    const mySurnames = new Set(
      (await getDb().query(
        `select distinct lower(n.surname) as s from person_names n
         join persons p on p.id = n.person_id where p.tree_id = $1 and p.deleted_at is null and n.surname <> ''`,
        [treeId(req)]
      )).rows.map(r => r.s)
    );

    const enriched = [];
    for (const m of rows) {
      const item = { ...m };
      item.in_my_tree = m.matched_tree_id === treeId(req);
      // Фото отдаём только для людей своего древа: чужие документы закрыты.
      item.avatar_document_id = item.in_my_tree ? m.matched_avatar_id : null;
      item.age_range = ageRange(m.matched_birth_date, m.matched_death_date);
      item.is_new = !m.viewed_at && m.is_auto;

      // Человек из чужого дерева, живой или скрытый владельцем: вместо имени
      // «<Private> Фамилия», без дат и возраста (решение владельца 02.10 —
      // чужим живые не показываются нигде). Подпись matched_name записана
      // при сравнении и содержит имя, поэтому подменяется здесь, при выдаче.
      if (!item.in_my_tree && m.matched_person_id && hiddenFromStrangers({
        living_status: m.matched_living_status,
        privacy_status: m.matched_privacy_status,
        death_date: m.matched_death_date
      })) {
        item.matched_name = privateDisplayName(m.matched_surname);
        item.matched_given_name = null;
        item.matched_birth_date = null;
        item.matched_death_date = null;
        item.age_range = null;
      }
      delete item.matched_living_status;
      delete item.matched_privacy_status;

      // Родство словами возможно, только когда оба человека в одном древе:
      // связи чужого древа нам недоступны.
      if (item.in_my_tree && m.matched_person_id && ownerPersonId) {
        item.relation_word_key = await relationKeyBetween(treeId(req), ownerPersonId, m.matched_person_id);
      } else {
        item.relation_word_key = null;
      }

      if (m.matched_tree_id && !item.in_my_tree) {
        const { rows: theirs } = await getDb().query(
          `select distinct lower(n.surname) as s from person_names n
           join persons p on p.id = n.person_id where p.tree_id = $1 and p.deleted_at is null and n.surname <> ''`,
          [m.matched_tree_id]
        );
        item.shared_surnames = theirs.map(r => r.s).filter(x => mySurnames.has(x)).slice(0, 8);
      } else {
        item.shared_surnames = [];
      }
      enriched.push(item);
    }
    res.json({ matches: enriched });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/dna/profiles/:profileId/matches', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const owns = (await getDb().query('select id from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!owns) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const d = matchSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into dna_matches (profile_id, matched_name, estimated_relationship, shared_cm, shared_segments, notes)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [req.params.profileId, d.matchedName, d.estimatedRelationship || null, d.sharedCm ?? null, d.sharedSegments ?? null, d.notes || null]
    );
    res.status(201).json({ match: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.patch('/trees/:treeId/dna/matches/:matchId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = z.object({ isFavorite: z.boolean().optional(), viewed: z.boolean().optional() }).parse(req.body);
    const sets = [], vals = [];
    if (d.isFavorite !== undefined) { vals.push(d.isFavorite); sets.push('is_favorite=$' + vals.length); }
    if (d.viewed) sets.push('viewed_at=now()');
    if (!sets.length) return res.status(400).json({ error: 'NOTHING_TO_UPDATE' });
    vals.push(req.params.matchId, treeId(req));
    const { rows } = await getDb().query(
      `update dna_matches m set ${sets.join(',')}
       from dna_profiles p
       where m.id=$${vals.length - 1} and m.profile_id=p.id and p.tree_id=$${vals.length}
       returning m.*`,
      vals
    );
    if (!rows[0]) return res.status(404).json({ error: 'MATCH_NOT_FOUND' });
    res.json({ match: rows[0] });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/dna/matches/:matchId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rowCount } = await getDb().query(
      `delete from dna_matches m using dna_profiles p where m.id=$1 and m.profile_id=p.id and p.tree_id=$2`,
      [req.params.matchId, treeId(req)]
    );
    if (!rowCount) return res.status(404).json({ error: 'MATCH_NOT_FOUND' });
    res.status(204).end();
  } catch (e) { next(e); }
});

export default router;
