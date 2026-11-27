import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb, withTransaction } from './db.js';
import { ownerOnlyProfileParams } from './dnaOwner.js';
import { DNA_CONSENT_VERSION, hasActiveConsent, sharingSql } from './dnaConsent.js';
import { GRANT_KINDS, UPLOAD_KINDS, activeGrantKinds, applyDisclosure, decideDisclosure, decideUploadConsent, grantSql } from './dnaConsentGrants.js';
import { writeEncryptedFile } from './dnaVault.js';
import { assertDnaKeyProviderConfigured } from './dnaKeyProvider.js';
import { DNA_MATCH_ALGORITHM_VERSION } from './dnaMatcher.js';
import { removeDnaDerivedFiles } from './dnaFileCleanup.js';

export async function cleanupProfileGenotype(genotypePath) { return removeDnaDerivedFiles(genotypePath); }
export async function finalizeDnaReplacement(genotypePath) { return cleanupProfileGenotype(genotypePath); }
import { runDnaTask } from './dnaJobs.js';
import { loadRelationKeys } from './treeTools.js';
import { relationCandidates } from './dnaRelationCandidates.js';
import { parseMatchesQuery, selectMatches } from './dnaMatchView.js';
import { assertPersonsInTree } from './treeScope.js';
import { hiddenFromStrangers, privateDisplayName } from './privacy.js';
import { heavy } from './heavyLimits.js';
import { getOwnedTree, getPersonNames, describePersonsForMatch, listSurnamesInTrees } from './treePublic.js';

const router = Router();
ownerOnlyProfileParams(router, getDb);
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');

await fs.mkdir(uploadDir, { recursive: true });
// Сырые файлы тестов (raw data от 23andMe/AncestryDNA/MyHeritage) обычно .txt/.csv/.zip —
// без ограничения по mime-типу, как у импорта GEDCOM.
const dnaUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 8, fieldSize: 4096 } });
const uploadsByUser = new Map();
async function reserveProtectedUpload(req, res, next) {
  try {
    await assertDnaKeyProviderConfigured();
    const userUploads = uploadsByUser.get(req.user.id) || 0;
    if (userUploads >= 2) return res.status(429).json({ error: 'DNA_BUSY' });
    uploadsByUser.set(req.user.id, userUploads + 1);
    req.setTimeout(120000);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const remaining = (uploadsByUser.get(req.user.id) || 1) - 1;
      if (remaining) uploadsByUser.set(req.user.id, remaining); else uploadsByUser.delete(req.user.id);
    };
    req.dnaUploadRelease = release;
    const releaseIfIdle = () => { if (!req.dnaUploadHandling) release(); };
    res.once('finish', releaseIfIdle); res.once('close', releaseIfIdle);
    next();
  } catch (error) { next(error); }
}
function safeDnaReport(error) {
  return { status: error.message === 'RAR_UNSUPPORTED' ? 'RAR_UNSUPPORTED' : 'PARSE_FAILED',
    errorCode: /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'DNA_SOURCE_UNREADABLE',
    vendor: null, totalSnps: null, ySnps: null, yCalled: null };
}
async function saveDnaReport(profileId, documentId, report) {
  await getDb().query(
    'update dna_profiles set raw_vendor=$1, raw_status=$2, raw_snp_count=$3, raw_y_snp_count=$4, raw_y_called_count=$5, raw_mt_snp_count=$7, raw_mt_called_count=$8, raw_genome_build=$9, raw_error_code=$10, raw_analyzed_at=now() where id=$6 and raw_file_document_id=$11 and deleted_at is null',
    [report.vendor || null, report.status, report.totalSnps ?? null, report.ySnps ?? null, report.yCalled ?? null, profileId, report.mtSnps ?? null, report.mtCalled ?? null, report.genomeBuild || null, report.errorCode || null, documentId]);
}

function treeId(req) { return req.params.treeId; }
// Шаг 4 (D8, DECISIONS.md): API только отмечает набор к пересчёту, сам пересчёт
// выполняет отдельный процесс apps/api/scripts/dna-worker.js (claimPendingBatch).
// Раньше здесь был enqueueProfileMatching — синхронная постановка в очередь внутри
// этого же процесса (см. DECISIONS.md D4/D8 про вынос тяжёлой работы из API).
async function markPendingMatch(profileId) {
  await getDb().query("update dna_profiles set match_status='PENDING' where id=$1 and deleted_at is null", [profileId]);
}
// ADR-DEP-001 D1: замена прямого select из trees — через публичный интерфейс дерева.
async function assertTree(ownerId, id) { return getOwnedTree(ownerId, id); }

const profileSchema = z.object({
  personId: z.string().uuid().optional(),
  testingCompany: z.string().trim().min(1).max(120),
  kitReference: z.string().trim().max(120).optional(),
  testedAt: z.string().trim().max(20).optional(),
  yHaplogroup: z.string().max(60).regex(/^[A-Za-z0-9+*._~'\\/@ -]*$/).optional(),
  yHaplogroupSource: z.string().trim().max(500).optional(),
  mtHaplogroup: z.string().max(60).regex(/^[A-Za-z0-9+*._~'\\/@ -]*$/).optional(),
  mtHaplogroupSource: z.string().trim().max(500).optional(),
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
function publicDnaProfile(row, extra = {}) {
  const { genotype_path, ...safe } = row;
  return { ...safe, ...extra };
}

router.get('/trees/:treeId/dna/profiles', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    // consent_active — есть активная запись согласия (интерфейс показывает её, а не флаг);
    // автоматические совпадения считаются только пока согласие есть у обеих сторон.
    const { rows } = await getDb().query(
      `select d.*,
              exists (select 1 from dna_consents c where c.profile_id = d.id and c.withdrawn_at is null) as consent_active,
              ${grantSql('d', 'rights')} as rights_active,
              ${grantSql('d', 'storage')} as storage_active,
              ${grantSql('d', 'disclosure')} as disclosure_active,
              (select count(*)::int from dna_matches m
                 left join dna_profiles mp on mp.id = m.matched_profile_id
                where m.profile_id = d.id
                  and (m.is_auto is not true or (m.algorithm_version=${DNA_MATCH_ALGORITHM_VERSION} and m.source_document_id is not distinct from d.raw_file_document_id and m.matched_source_document_id is not distinct from mp.raw_file_document_id and ${sharingSql('d')} and ${sharingSql('mp')}))) as match_count
       from dna_profiles d
       where d.tree_id = $1 and d.created_by=$2 and d.deleted_at is null order by d.created_at desc`,
      [treeId(req), req.user.id]
    );
    // ADR-DEP-001 D1: имя человека — пачкой через публичный интерфейс дерева,
    // не прямым JOIN persons/person_names (было: left join persons/person_names выше).
    const names = await getPersonNames(rows.map(row => row.person_id));
    for (const row of rows) Object.assign(row, names.get(row.person_id));
  res.json({ profiles: rows.map(row => publicDnaProfile(row)) });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/dna/profiles', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = profileSchema.parse(req.body);
    if ((d.mtHaplogroup && !d.mtHaplogroupSource) || (d.yHaplogroup && !d.yHaplogroupSource)) return res.status(400).json({ error: 'HAPLOGROUP_SOURCE_REQUIRED' });
    await assertPersonsInTree(treeId(req), [d.personId]);
    const { rows } = await getDb().query(
      `insert into dna_profiles (tree_id, person_id, testing_company, kit_reference, tested_at, y_haplogroup, notes, created_by, share_for_matching, y_haplogroup_source, mt_haplogroup, mt_haplogroup_source)
       values ($1,$2,$3,$4,$5,$6,$7,$8,false,$9,$10,$11) returning *`,
      [treeId(req), d.personId || null, d.testingCompany, d.kitReference || null, d.testedAt || null, d.yHaplogroup || null, d.notes || null, req.user.id, d.yHaplogroupSource || null, d.mtHaplogroup || null, d.mtHaplogroupSource || null]
    );
    // Сравнение выключено, пока владелец набора не даст согласие (POST …/consent).
    res.status(201).json({ profile: publicDnaProfile(rows[0], { match_count: 0, consent_active: false, rights_active: false, storage_active: false, disclosure_active: false }) });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Загрузка сырого файла теста (raw data) — переиспользует общую таблицу documents,
// скачивание идёт через уже существующий общий эндпоинт /trees/:treeId/documents/:id/file.
router.post('/trees/:treeId/dna/profiles/:profileId/file', ...heavy.dnaFile, reserveProtectedUpload, dnaUpload.single('file'), async (req, res, next) => {
  req.dnaUploadHandling = true;
  let sourceCommitted = false, encryptedPath, replacedGenotypePath;
  try {
    await assertTree(req.user.id, treeId(req));
    if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
    const profile = (await getDb().query('select * from dna_profiles where id=$1 and tree_id=$2 and created_by=$3 and deleted_at is null', [req.params.profileId, treeId(req), req.user.id])).rows[0];
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const given = UPLOAD_KINDS.filter(kind => req.body && req.body[kind] === 'true');
    if (given.length && req.body.consentVersion !== DNA_CONSENT_VERSION) return res.status(409).json({ error: 'CONSENT_VERSION_MISMATCH', current: DNA_CONSENT_VERSION });
    const initial = decideUploadConsent([...await activeGrantKinds(getDb(), profile.id), ...given]);
    if (!initial.ok) return res.status(409).json({ error: 'CONSENT_REQUIRED', missing: initial.missing });
    const documentId = crypto.randomUUID();
    const storedName = 'dna-' + documentId + '.enc';
    encryptedPath = path.join(uploadDir, storedName);
    const context = { documentId, ownerId: req.user.id, kind: 'raw' };
    // Key-service calls and encryption are outside the database transaction.
    await writeEncryptedFile(encryptedPath, req.file.buffer, context);
    req.file.buffer.fill(0);
    await withTransaction(async client => {
      const locked = (await client.query('select id,raw_file_document_id,genotype_path from dna_profiles where id=$1 and created_by=$2 and deleted_at is null for update', [profile.id, req.user.id])).rows[0];
      if (!locked) throw Object.assign(new Error('PROFILE_NOT_FOUND'), { status: 404 });
      const decision = decideUploadConsent([...await activeGrantKinds(client, profile.id), ...given]);
      if (!decision.ok) throw Object.assign(new Error('CONSENT_REQUIRED'), { status: 409 });
      for (const kind of given) await client.query(
        'insert into dna_consent_grants(profile_id,kind,user_id,consent_version) values($1,$2,$3,$4) on conflict(profile_id,kind) where withdrawn_at is null do nothing',
        [profile.id, kind, req.user.id, DNA_CONSENT_VERSION]);
      if (locked.raw_file_document_id) await client.query(
        'update documents set is_dna=true,dna_owner_id=$2,dna_removed_at=now() where id=$1 and tree_id=$3 and (dna_owner_id is null or dna_owner_id=$2)',
        [locked.raw_file_document_id, req.user.id, treeId(req)]);
      await client.query(
        'insert into documents(id,tree_id,person_id,original_name,stored_name,mime_type,size_bytes,storage_path,is_dna,dna_owner_id) values($1,$2,$3,$4,$5,$6,$7,$8,true,$9)',
        [documentId, treeId(req), profile.person_id, req.file.originalname, storedName, req.file.mimetype || 'application/octet-stream', req.file.size, encryptedPath, req.user.id]);
      replacedGenotypePath = locked.genotype_path;
      await client.query("update dna_profiles set raw_file_document_id=$1,raw_status='PENDING',raw_error_code=null,raw_vendor=null,raw_snp_count=null,raw_y_snp_count=null,raw_y_called_count=null,raw_mt_snp_count=null,raw_mt_called_count=null,raw_genome_build=null,raw_analyzed_at=null,genotype_path=null,genotype_snp_count=null where id=$2", [documentId, profile.id]);
    });
    sourceCommitted = true;
    if (replacedGenotypePath) { try { await finalizeDnaReplacement(replacedGenotypePath); } catch (error) { console.error('Не удалось удалить старый кэш ДНК:', replacedGenotypePath, error.message); } }
    let report;
    try { report = await runDnaTask({ task: 'inspect', path: encryptedPath, context }); }
    catch (error) { report = safeDnaReport(error); }
    await saveDnaReport(profile.id, documentId, report);
    await markPendingMatch(profile.id);
    res.status(201).json({ documentId, report });
  } catch (error) {
    if (encryptedPath && !sourceCommitted) await fs.rm(encryptedPath, { force: true }).catch(() => {});
    next(error);
  } finally { req.file?.buffer?.fill(0); req.dnaUploadRelease?.(); }
});

// Re-analysis uses authenticated decryption inside the bounded worker.
router.post('/trees/:treeId/dna/profiles/:profileId/analyze', ...heavy.dnaAction, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const source = (await getDb().query(
      'select d.id,d.storage_path,d.stored_name from dna_profiles p join documents d on d.id=p.raw_file_document_id and d.tree_id=p.tree_id and d.dna_owner_id=p.created_by and d.dna_removed_at is null where p.id=$1 and p.tree_id=$2 and p.created_by=$3 and p.deleted_at is null',
      [req.params.profileId, treeId(req), req.user.id])).rows[0];
    if (!source) return res.status(404).json({ error: 'RAW_FILE_NOT_FOUND' });
    if (!/^dna-[0-9a-f-]+\.enc$/i.test(source.stored_name || '')) {
      return res.status(409).json({ report: { status: 'REUPLOAD_REQUIRED', errorCode: 'DNA_LEGACY_REUPLOAD_REQUIRED' } });
    }
    let report;
    try { report = await runDnaTask({ task: 'inspect', path: source.storage_path, context: { documentId: source.id, ownerId: req.user.id, kind: 'raw' } }); }
    catch (error) { report = safeDnaReport(error); }
    await saveDnaReport(req.params.profileId, source.id, report);
    res.json({ report });
  } catch (error) { next(error); }
});

// Частичное обновление набора (в т.ч. ввод Y-гаплогруппы по отчёту лаборатории).
router.patch('/trees/:treeId/dna/profiles/:profileId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = profilePatchSchema.parse(req.body);
    if (['mtHaplogroup','mtHaplogroupSource','yHaplogroup','yHaplogroupSource'].some(key => d[key] !== undefined)) {
      const current = (await getDb().query('select y_haplogroup, y_haplogroup_source, mt_haplogroup, mt_haplogroup_source from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
      if (!current) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      for (const [key, col] of [['yHaplogroup','y_haplogroup'],['mtHaplogroup','mt_haplogroup']]) {
        const group = d[key] === undefined ? current[col] : d[key];
        const source = d[key + 'Source'] === undefined ? current[col + '_source'] : d[key + 'Source'];
        if (group && !source) return res.status(400).json({ error: 'HAPLOGROUP_SOURCE_REQUIRED' });
      }
    }
    await assertPersonsInTree(treeId(req), [d.personId]);
    // Включить сравнение можно только после согласия (POST …/consent); выключить — всегда.
    if (d.shareForMatching === true && !(await hasActiveConsent(req.params.profileId))) {
      return res.status(409).json({ error: 'CONSENT_REQUIRED' });
    }
    const cols = { person_id: 'personId', testing_company: 'testingCompany', kit_reference: 'kitReference', tested_at: 'testedAt', y_haplogroup: 'yHaplogroup', y_haplogroup_source: 'yHaplogroupSource', mt_haplogroup: 'mtHaplogroup', mt_haplogroup_source: 'mtHaplogroupSource', notes: 'notes', share_for_matching: 'shareForMatching' };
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
    // Выключение сравнения через PATCH — тот же отзыв согласия, что и DELETE …/consent:
    // иначе следующее включение прошло бы без нового согласия.
    if (d.shareForMatching === false) {
      await getDb().query('update dna_consents set withdrawn_at = now() where profile_id=$1 and withdrawn_at is null', [rows[0].id]);
    }
    // Пересчитываем при любом изменении набора: привязали человека, включили
    // обратно сравнение — совпадения должны обновиться сами. Только при согласии.
    const consentActive = await hasActiveConsent(rows[0].id);
    if (rows[0].share_for_matching === true && consentActive && rows[0].raw_file_document_id) await markPendingMatch(rows[0].id);
  res.json({ profile: publicDnaProfile(rows[0], { consent_active: consentActive }) });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Ручной перезапуск сравнения для набора.
router.post('/trees/:treeId/dna/profiles/:profileId/rematch', ...heavy.dnaAction, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const profile = (await getDb().query('select * from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (!profile.raw_file_document_id) return res.status(400).json({ error: 'NO_RAW_FILE' });
    if (profile.share_for_matching !== true || !(await hasActiveConsent(profile.id))) return res.status(400).json({ error: 'MATCHING_NOT_ENABLED' });
    await markPendingMatch(profile.id);
    res.status(202).json({ queued: true });
  } catch (e) { next(e); }
});

// Согласие на сравнение ДНК (WORK_PLAN, Безопасность, 1.26). Даёт владелец дерева, пользователь
// видит текст версии DNA_CONSENT_VERSION и присылает её же. Повторный вызов при активном
// согласии ничего не меняет. Согласие включает сравнение набора; отзыв выключает.
router.post('/trees/:treeId/dna/profiles/:profileId/consent', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { version } = z.object({ version: z.string().trim().max(40) }).parse(req.body);
    if (version !== DNA_CONSENT_VERSION) return res.status(409).json({ error: 'CONSENT_VERSION_MISMATCH', current: DNA_CONSENT_VERSION });
    const result = await withTransaction(async (client) => {
      const profile = (await client.query('select id from dna_profiles where id=$1 and tree_id=$2 for update', [req.params.profileId, treeId(req)])).rows[0];
      if (!profile) return null;
      const inserted = await client.query(
        `insert into dna_consents (profile_id, user_id, consent_version) values ($1,$2,$3)
         on conflict (profile_id) where withdrawn_at is null do nothing`,
        [profile.id, req.user.id, version]
      );
      const updated = (await client.query('update dna_profiles set share_for_matching = true where id=$1 returning *', [profile.id])).rows[0];
      return { created: inserted.rowCount > 0, profile: updated };
    });
    if (!result) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (result.profile.raw_file_document_id) await markPendingMatch(result.profile.id);
    res.status(result.created ? 201 : 200).json({ profile: publicDnaProfile(result.profile, { consent_active: true }) });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

// Отзыв согласия: сравнение выключается, пары с этим набором перестают показываться обеим
// сторонам (фильтр в GET …/matches); сами строки совпадений не удаляются.
router.delete('/trees/:treeId/dna/profiles/:profileId/consent', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const profile = await withTransaction(async (client) => {
      const found = (await client.query('select id from dna_profiles where id=$1 and tree_id=$2 for update', [req.params.profileId, treeId(req)])).rows[0];
      if (!found) return null;
      await client.query('update dna_consents set withdrawn_at = now() where profile_id=$1 and withdrawn_at is null', [found.id]);
      return (await client.query('update dna_profiles set share_for_matching = false where id=$1 returning *', [found.id])).rows[0];
    });
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    res.json({ profile: publicDnaProfile(profile, { consent_active: false }) });
  } catch (e) { next(e); }
});

// Согласия rights (право на данные), storage (хранение файла), disclosure (раскрытие владельца и
// дерева совпавшему) — отдельные от согласия на сравнение и друг от друга. Выдача идемпотентна,
// отзыв всегда возможен; сами файлы и совпадения отзыв не удаляет.
router.post('/trees/:treeId/dna/profiles/:profileId/grants/:kind', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    if (!GRANT_KINDS.includes(req.params.kind)) return res.status(400).json({ error: 'INVALID_KIND' });
    const { version } = z.object({ version: z.string().trim().max(40) }).parse(req.body);
    if (version !== DNA_CONSENT_VERSION) return res.status(409).json({ error: 'CONSENT_VERSION_MISMATCH', current: DNA_CONSENT_VERSION });
    const created = await withTransaction(async (client) => {
      const profile = (await client.query('select id from dna_profiles where id=$1 and tree_id=$2 for update', [req.params.profileId, treeId(req)])).rows[0];
      if (!profile) return null;
      const inserted = await client.query(
        `insert into dna_consent_grants (profile_id, kind, user_id, consent_version) values ($1,$2,$3,$4)
         on conflict (profile_id, kind) where withdrawn_at is null do nothing`,
        [profile.id, req.params.kind, req.user.id, version]
      );
      return { created: inserted.rowCount > 0 };
    });
    if (!created) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    res.status(created.created ? 201 : 200).json({ kind: req.params.kind, active: true });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/dna/profiles/:profileId/grants/:kind', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    if (!GRANT_KINDS.includes(req.params.kind)) return res.status(400).json({ error: 'INVALID_KIND' });
    const found = await withTransaction(async (client) => {
      const profile = (await client.query('select id from dna_profiles where id=$1 and tree_id=$2 for update', [req.params.profileId, treeId(req)])).rows[0];
      if (!profile) return false;
      await client.query('update dna_consent_grants set withdrawn_at = now() where profile_id=$1 and kind=$2 and withdrawn_at is null', [profile.id, req.params.kind]);
    return true;
    });
    if (!found) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    res.json({ kind: req.params.kind, active: false });
  } catch (e) { next(e); }
});

export async function deleteDnaProfile({ transaction, profileId, treeIdValue, userId, cleanup = cleanupProfileGenotype }) {
  const found = await transaction(async client => {
    const profile = (await client.query('select id,raw_file_document_id,genotype_path from dna_profiles where id=$1 and tree_id=$2 and created_by=$3 and deleted_at is null for update', [profileId, treeIdValue, userId])).rows[0];
    if (!profile) return false;
    await client.query('update dna_profiles set deleted_at=now(),share_for_matching=false where id=$1', [profile.id]);
    if (profile.raw_file_document_id) await client.query('update documents set is_dna=true,dna_owner_id=$2,dna_removed_at=now() where id=$1 and (dna_owner_id is null or dna_owner_id=$2)', [profile.raw_file_document_id, userId]);
    await client.query('update dna_consents set withdrawn_at=now() where profile_id=$1 and withdrawn_at is null', [profile.id]);
    await client.query('update dna_consent_grants set withdrawn_at=now() where profile_id=$1 and withdrawn_at is null', [profile.id]);
    await client.query('update dna_lineage_consents set withdrawn_at=now() where profile_id=$1 and withdrawn_at is null', [profile.id]);
    return { genotypePath: profile.genotype_path };
  });
  if (!found) return false;
  try { await cleanup(found.genotypePath); } catch (error) { console.error('Не удалось удалить кэш ДНК:', found.genotypePath, error.message); }
  return true;
}
router.delete('/trees/:treeId/dna/profiles/:profileId', async (req, res, next) => {
  try { await assertTree(req.user.id, treeId(req)); const deleted = await deleteDnaProfile({ transaction: withTransaction, profileId: req.params.profileId, treeIdValue: treeId(req), userId: req.user.id }); if (!deleted) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' }); res.status(204).end(); } catch (e) { next(e); }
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
    // Параметры страницы: limit (1–100), offset, q, sort (cm | segments | name), group. Без limit страниц нет: ответ целиком, как раньше.
    const parsed = parseMatchesQuery(req.query);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const owns = (await getDb().query('select id from dna_profiles where id=$1 and tree_id=$2', [req.params.profileId, treeId(req)])).rows[0];
    if (!owns) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    // К каждому совпадению подтягиваем сведения о человеке с другой стороны:
    // имя, даты, фото и древо. Так карточка показывает возраст, отметку
    // «есть в вашем древе» и общие фамилии — как на карточке MyHeritage.
    // Дата рождения и смерти берутся подзапросом на одно событие: несколько событий одного вида не размножают совпадение.
    const { rows } = await getDb().query(
      `select m.*,
              mp.tree_id     as matched_tree_id,
              mp.person_id   as matched_person_id,
              t.name         as matched_tree_name,
              u.name         as matched_owner_name,
              ${grantSql('own', 'disclosure')} as own_disclosure,
              ${grantSql('mp', 'disclosure')} as mp_disclosure
       from dna_matches m
       join dna_profiles own on own.id = m.profile_id
       left join dna_profiles mp on mp.id = m.matched_profile_id
       left join trees t on t.id = mp.tree_id
       left join users u on u.id = t.owner_id
       where m.profile_id = $1
         and (m.is_auto is not true or (m.algorithm_version=${DNA_MATCH_ALGORITHM_VERSION} and m.source_document_id is not distinct from own.raw_file_document_id and m.matched_source_document_id is not distinct from mp.raw_file_document_id and ${sharingSql('own')} and ${sharingSql('mp')}))
       order by m.shared_cm desc nulls last, m.created_at desc, m.id desc`,
      [req.params.profileId]
    );
    // ADR-DEP-001 D1: описание человека с другой стороны совпадения (имя, даты,
    // фото, статусы) — пачкой через публичный интерфейс дерева, не прямым JOIN
    // persons/person_names/events (было: left join persons p2/person_names n выше).
    const matchedPeople = await describePersonsForMatch(rows.map(row => row.matched_person_id));
    for (const row of rows) {
      const info = matchedPeople.get(row.matched_person_id) || {};
      row.matched_given_name = info.given_name ?? null;
      row.matched_surname = info.surname ?? null;
      row.matched_birth_date = info.birth_date ?? null;
      row.matched_death_date = info.death_date ?? null;
      row.matched_avatar_id = info.avatar_document_id ?? null;
      row.matched_living_status = info.living_status ?? null;
      row.matched_privacy_status = info.privacy_status ?? null;
    }


    // Человек, к которому привязан наш собственный набор: от него считается родство. Граф связей
    // дерева читается один раз на запрос, а не заново для каждого совпадения.
    const ownerPersonId = (await getDb().query(
      'select person_id from dna_profiles where id=$1', [req.params.profileId]
    )).rows[0]?.person_id || null;
    const relationKeyFor = await loadRelationKeys(treeId(req), ownerPersonId);

    // Фамилии своего древа — для пересечения с фамилиями чужого.
    const mySurnames = new Set((await listSurnamesInTrees([treeId(req)])).get(treeId(req)) || []);

    // Первый проход — дешёвый и для всех строк: подстановка имён чужих живых, родство, возраст.
    // Поиск, сортировка и счётчики групп работают по его результату, то есть по уже замаскированным данным.
    const items = [];
    const disclosed = new Map();
    for (const m of rows) {
      const item = { ...m };
      delete item.genotype_path;
      delete item.source_document_id;
      delete item.matched_source_document_id;
      item.in_my_tree = m.matched_tree_id === treeId(req);
      // Владелец, название дерева и общие фамилии чужого совпадения — только если раскрытие
      // дано у обеих сторон пары (отдельное согласие, миграция 031); свои люди — всегда.
      const disclose = decideDisclosure({ inMyTree: item.in_my_tree, own: m.own_disclosure, other: m.mp_disclosure });
      delete item.own_disclosure;
      delete item.mp_disclosure;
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
      delete item.matched_avatar_id;

      // Родство словами возможно, только когда оба человека в одном древе:
      // связи чужого древа нам недоступны.
      item.relation_word_key = item.in_my_tree && m.matched_person_id && ownerPersonId ? relationKeyFor(m.matched_person_id) : null;
      item.shared_surnames = [];
      disclosed.set(item, disclose);
      items.push(item);
    }

    // Только для строк выбранной страницы: общие фамилии чужих деревьев одним запросом на все деревья страницы.
    const picked = selectMatches(items, parsed.value);
    const foreignTreeIds = [...new Set(picked.page
      .filter(item => item.matched_tree_id && !item.in_my_tree && disclosed.get(item)).map(item => item.matched_tree_id))];
    const surnamesByTree = await listSurnamesInTrees(foreignTreeIds);
    const enriched = picked.page.map(item => {
      const disclose = disclosed.get(item);
      if (item.matched_tree_id && !item.in_my_tree && disclose) {
        item.shared_surnames = (surnamesByTree.get(item.matched_tree_id) || []).filter(x => mySurnames.has(x)).slice(0, 8);
      }
      // Для людей вне своего дерева — до трёх вариантов родства по сМ с вероятностями (оценка модели, не факт).
      item.dna_candidates = item.in_my_tree || !item.is_auto ? null : relationCandidates(item.shared_cm);
      return disclose ? item : applyDisclosure(item);
    });
    res.json({ matches: enriched, total: picked.total, all: picked.all, groups: picked.groups, limit: parsed.value.limit, offset: parsed.value.offset });
  } catch (e) { next(e); }
});

router.post('/trees/:treeId/dna/profiles/:profileId/matches', ...heavy.dnaAction, async (req, res, next) => {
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

