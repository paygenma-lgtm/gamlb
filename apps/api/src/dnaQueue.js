// Consent-aware background matching. CPU work stays in bounded worker threads.
// Each pair is published only after both inputs have been checked again.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readProtectedGenotypeStore } from './dnaProtectedGenotypes.js';
import fsp from 'node:fs/promises';
async function readCacheMetadata(file, context) { await fsp.access(file); const cache = await readProtectedGenotypeStore(file, context); try { return cache.metadata; } finally { cache.clear(); } }
import { getDb, withTransaction } from './db.js';
import { GENOTYPE_VERSION } from './dnaGenotypes.js';
import { DNA_MATCH_ALGORITHM_VERSION, estimateRelationshipKey } from './dnaMatcher.js';
import { hasActiveConsent as defaultHasActiveConsent, sharingSql } from './dnaConsent.js';
import { grantSql } from './dnaConsentGrants.js';
import { runDnaTask } from './dnaJobs.js';
import { getPersonNames } from './treePublic.js';

// Временные сбои (сеть, БД, KMS, таймаут воркера) не равны постоянным: набор не получает FAILED с первой
// ошибки, а повторяется. Политика (решение владельца 05.11.2026): 5 попыток всего, паузы 30, 60, 120, 240 с,
// после пятой неудачи — FAILED, как раньше. Новых значений match_status нет.
export const TRANSIENT_RETRY_DELAYS_MS = [30000, 60000, 120000, 240000];
const TRANSIENT_MESSAGES = new Set(['DNA_TIMEOUT', 'DNA_WORKER_FAILED', 'DNA_KMS_UNAVAILABLE',
  'Connection terminated unexpectedly', 'timeout exceeded when trying to connect']);
const TRANSIENT_CODES = new Set(['57014', '53300', '57P01', '57P03', '40001', '40P01',
  'ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);
export function isTransientError(error) {
  if (!error) return false;
  if (TRANSIENT_MESSAGES.has(error.message)) return true;
  const code = String(error.code || '');
  return TRANSIENT_CODES.has(code) || code.startsWith('08');
}

// Воркер берёт новую порцию, только когда прежняя досчитана: иначе при остановке в памяти
// копятся наборы, уже отмеченные RUNNING.
export const claimWhenIdle = async (queue, limit) =>
  queue.pendingCount() > 0 || queue.activity().busy ? 0 : queue.claimPendingBatch(limit);

export function createDnaQueue({ database = getDb, transaction = withTransaction, task = runDnaTask, activeConsent = defaultHasActiveConsent, readCache = readCacheMetadata } = {}) {
  const hasActiveConsent = activeConsent;
  const pending = new Set();
  const failures = new Map();
  const attempts = new Map();   // id -> число неудачных попыток подряд
  const delayed = new Map();    // id -> момент, когда набор вернётся в очередь
  let running = false, retryTimer = null, delayTimer = null;
  const idleWaiters = [];
  const isIdle = () => !running && !retryTimer && pending.size === 0;
  // Время последнего продвижения обработки — для проверки живости воркера (dnaWorkerHealth.js).
  let progressAt = 0;
  const touch = () => { progressAt = Date.now(); };
  // PENDING ставит API, в том числе пока набор ждёт или считается. Новые наборы забираются только
  // освободившимся воркером, поэтому этот запрос не затирается: он должен дожить до следующего забора.
  const setStatus = (id, state) => database().query(
    "update dna_profiles set match_status=$1 where id=$2 and match_status is distinct from 'PENDING'", [state, id]);
  async function permitted(client, ids) {
    return (await client.query(`select d.id, d.raw_file_document_id from dna_profiles d where d.id=any($1::uuid[])
      and ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')}`, [ids])).rows;
  }
  async function ensureGenotypeStore(profile) {
    if (!profile.raw_file_document_id) return null;
    const doc = (await database().query('select storage_path,stored_name from documents where id=$1 and tree_id=$2 and (dna_owner_id is null or dna_owner_id=$3) and dna_removed_at is null', [profile.raw_file_document_id, profile.tree_id, profile.created_by])).rows[0];
    if (!doc) return null;
    touch();
    if (doc.stored_name && !/^dna-[0-9a-f-]+\.enc$/i.test(doc.stored_name)) {
      throw Object.assign(new Error('DNA_LEGACY_REUPLOAD_REQUIRED'), { status: 409 });
    }
    const context = { documentId: profile.raw_file_document_id, ownerId: profile.created_by, kind: 'genotypes' };
    const output = path.join(path.dirname(doc.storage_path), 'geno-protected-v1-g' + GENOTYPE_VERSION + '-' + profile.id + '-' + profile.raw_file_document_id + '.enc');
    let meta;
    const failed = failures.get(output);
    if (failed?.retryAfter > Date.now()) throw Object.assign(new Error(failed.errorCode), { status: 422 });
    failures.delete(output);
    try { meta = await readCache(output, context); }
    catch (error) {
      if (['DNA_VAULT_INVALID', 'INVALID_GENOTYPE_STORE'].includes(error.message)) {
        // Preserve the damaged derived ciphertext; rebuild only from the authenticated source.
        // KMS/permission/I/O failures must never be mistaken for corrupt data.
        await fsp.rename(output, output + '.invalid-' + randomUUID() + '.enc').catch(e => { if (e.code !== 'ENOENT') throw e; });
      } else if (error.code !== 'ENOENT') throw error;
    }
    touch();
    if (!meta || meta.version !== GENOTYPE_VERSION || meta.rawFileDocumentId !== profile.raw_file_document_id) {
      try { meta = await task({ task: 'build', rawPath: doc.storage_path, outPath: output, rawFileDocumentId: profile.raw_file_document_id, context }); }
      catch (error) {
        if (error.message === 'DNA_BUSY' || isTransientError(error)) throw error;
        const errorCode = /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'DNA_SOURCE_UNREADABLE';
        if (failures.size >= 1000) failures.delete(failures.keys().next().value);
        failures.set(output, { errorCode, retryAfter: Date.now() + 600000 });
        throw Object.assign(new Error(errorCode), { status: 422 });
      }
      touch();
    }
    if (meta.errorCode) throw Object.assign(new Error(meta.errorCode), { status: 422 });
    await database().query('update dna_profiles set genotype_path=$1, genotype_snp_count=$2, genotype_built_at=now() where id=$3 and raw_file_document_id=$4', [output, meta.snpCount, profile.id, profile.raw_file_document_id]);
    return meta.snpCount ? { path: output, context, snpCount: meta.snpCount } : null;
  }
  async function upsert(client, a, b, result) {
    await client.query(
      `insert into dna_matches (profile_id, matched_profile_id, matched_name, relationship_key, shared_cm,
       shared_segments, segment_count, largest_segment_cm, is_auto, computed_at, algorithm_version, source_document_id, matched_source_document_id)
       values ($1,$2,$3,$4,$5,$6,$6,$7,true,now(),${DNA_MATCH_ALGORITHM_VERSION},$8,$9)
       on conflict (profile_id, matched_profile_id) where is_auto
       do update set matched_name=excluded.matched_name, relationship_key=excluded.relationship_key, shared_cm=excluded.shared_cm,
       shared_segments=excluded.shared_segments, segment_count=excluded.segment_count, largest_segment_cm=excluded.largest_segment_cm,
       computed_at=now(), algorithm_version=${DNA_MATCH_ALGORITHM_VERSION}, source_document_id=excluded.source_document_id, matched_source_document_id=excluded.matched_source_document_id`,
      [a.id, b.id, [b.given_name, b.surname].filter(Boolean).join(' ') || b.testing_company || 'GAMLB',
       estimateRelationshipKey(result.totalCm, result.coverage), result.totalCm, result.segmentCount, result.largestSegmentCm,
       a.raw_file_document_id, b.raw_file_document_id]);
  }
  async function processProfile(profileId) {
    const profile = (await database().query('select d.* from dna_profiles d where d.id=$1', [profileId])).rows[0];
    if (!profile) return;
    if (profile.person_id) {
      const names = await getPersonNames([profile.person_id], database);
      Object.assign(profile, names.get(profile.person_id));
    }
    if (profile.share_for_matching !== true || !(await hasActiveConsent(profile.id)) || !(await permitted(database(), [profile.id])).length) {
      await setStatus(profileId, 'NOT_SHARED'); return;
    }
    await setStatus(profileId, 'RUNNING');
    touch();
    const mine = await ensureGenotypeStore(profile);
    if (!mine) { await setStatus(profileId, 'NO_DATA'); return; }
    const others = (await database().query(`select d.* from dna_profiles d
      where d.id<>$1 and ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')} and d.raw_file_document_id is not null`, [profileId])).rows;
    const otherNames = await getPersonNames(others.map(o => o.person_id), database);
    for (const other of others) Object.assign(other, otherNames.get(other.person_id));
    let found = 0, skipped = 0;
    for (const other of others) {
      touch();
      let result, comparing = false;
      try {
        const theirs = await ensureGenotypeStore(other);
        if (!theirs) { skipped++; continue; }
        touch();
        comparing = true;
        result = await task({ task: 'compareStores', paths: [mine.path, theirs.path], contexts: [mine.context, theirs.context] });
        touch();
      } catch (e) {
        // Временный сбой не должен портить чужой профиль: набор повторится целиком.
        // Исключение — превышение времени сравнения именно этой пары (DNA_TIMEOUT при compareStores): как и раньше,
        // пара пропускается (INPUT_UNAVAILABLE у соседа), остальные сравнения продолжаются, а не повторяются все пять раз.
        const pairTimeout = comparing && e.message === 'DNA_TIMEOUT';
        if (e.message === 'DNA_BUSY' || (isTransientError(e) && !pairTimeout)) throw e;
        skipped++;
        // An invalid peer must not interrupt or hide unrelated comparisons.
        await setStatus(other.id, 'INPUT_UNAVAILABLE');
        continue;
      }
      const published = await transaction(async client => {
        const current = await permitted(client, [profile.id, other.id]);
        if (current.length !== 2 || current.some(p => p.raw_file_document_id !== (p.id === profile.id ? profile.raw_file_document_id : other.raw_file_document_id))) return false;
        if (result.segmentCount) { await upsert(client, profile, other, result); await upsert(client, other, profile, result); }
        else await client.query(`update dna_matches set algorithm_version=0 where is_auto and
          ((profile_id=$1 and matched_profile_id=$2) or (profile_id=$2 and matched_profile_id=$1))`, [profile.id, other.id]);
        return result.segmentCount > 0;
      });
      if (published) found++;
    }
    await setStatus(profileId, 'DONE:' + found + (skipped ? ';SKIPPED:' + skipped : ''));
  }
  // Запись статуса не должна ронять цикл очереди (БД может быть недоступна как раз из-за сбоя).
  async function markStatus(id, state) {
    try { await setStatus(id, state); }
    catch (e) { console.error('[dna] не удалось записать статус набора:', e.code || 'DB_ERROR'); }
  }
  // Один таймер на ближайший срок возврата; готовые наборы возвращаются в очередь, неготовые ждут.
  function scheduleDelayed() {
    if (delayTimer) { clearTimeout(delayTimer); delayTimer = null; }
    if (!delayed.size) return;
    const next = Math.min(...delayed.values());
    delayTimer = setTimeout(() => {
      delayTimer = null;
      const now = Date.now();
      for (const [id, readyAt] of [...delayed]) if (readyAt <= now) { delayed.delete(id); pending.add(id); }
      scheduleDelayed();
      if (pending.size && !retryTimer) void drain().catch(e => console.error('[dna] queue failure:', e.code || 'QUEUE_FAILED'));
    }, Math.max(0, next - Date.now()));
    delayTimer.unref?.();
  }
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (pending.size) {
        const id = pending.values().next().value; pending.delete(id);
        touch();
        try { await processProfile(id); attempts.delete(id); }
        catch (e) {
          if (e.message === 'DNA_BUSY') {
            pending.add(id);
            retryTimer = setTimeout(() => { retryTimer = null; drain(); }, 1000);
            retryTimer.unref?.(); break;
          }
          if (isTransientError(e)) {
            const failed = (attempts.get(id) || 0) + 1;
            if (failed <= TRANSIENT_RETRY_DELAYS_MS.length) {
              attempts.set(id, failed);
              // Набор уже поставлен заново во время обработки: он и так будет обработан, второй возврат по таймеру не нужен.
              if (pending.has(id)) continue;
              delayed.set(id, Date.now() + TRANSIENT_RETRY_DELAYS_MS[failed - 1]);
              scheduleDelayed();
              continue;
            }
            attempts.delete(id);
            await markStatus(id, 'FAILED');
            continue;
          }
          attempts.delete(id);
          const state = ['UNKNOWN_BUILD','UNSUPPORTED_BUILD','DNA_LEGACY_REUPLOAD_REQUIRED'].includes(e.message) ? e.message : 'FAILED';
          await markStatus(id, state);
        }
      }
    } finally {
      running = false;
      if (isIdle()) idleWaiters.splice(0).forEach(done => done());
    }
  }
  // Явная постановка (действие пользователя, перезапуск) отменяет отложенный возврат: набор обрабатывается сразу.
  function enqueueProfileMatching(id) {
    if (delayed.delete(id)) scheduleDelayed();
    pending.add(id);
    if (!retryTimer) void drain().catch(e => console.error('[dna] queue failure:', e.code || 'QUEUE_FAILED'));
  }
  // Решение владельца D7 (DECISIONS.md, шаг 4): при старте API в очередь ставятся только
  // новые наборы (match_status ещё не выставлен) и прерванные (остались в RUNNING после
  // падения процесса) — а не все совместимые наборы разом. Уже посчитанные совпадения
  // (NOT_SHARED/NO_DATA/DONE:.../коды ошибок) пересчёт при каждом старте не ждут; принудительный
  // пересчёт одного набора остаётся отдельным действием (POST …/rematch).
  async function enqueueAllShared() {
    const { rows } = await database().query(
      `select d.id from dna_profiles d
       where ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')}
         and d.raw_file_document_id is not null
         and (d.match_status is null or d.match_status = 'RUNNING')`);
    rows.forEach(row => enqueueProfileMatching(row.id)); return rows.length;
  }
  // Шаг 4 (D4/D8, DECISIONS.md): claim-запрос для процесса-воркера (apps/api/scripts/dna-worker.js).
  // Атомарно забирает до limit наборов, отмеченных API как PENDING (dna.js — после загрузки,
  // согласия или ручного запроса пересчёта), и пробуждает их обработку. for update skip locked —
  // чтобы несколько работающих копий воркера (на будущее) не забирали один и тот же набор дважды;
  // сейчас предполагается один воркер, но запрос этого не требует.
  async function claimPendingBatch(limit = 5) {
    const { rows } = await database().query(
      `update dna_profiles set match_status='RUNNING'
         where id in (
           select id from dna_profiles
            where match_status = 'PENDING' and deleted_at is null
            order by created_at
            for update skip locked
            limit $1
         )
        returning id`,
      [limit]
    );
    rows.forEach(row => enqueueProfileMatching(row.id));
    return rows.length;
  }
  // Разрешается, когда нет выполняемых и ожидающих наборов, включая повтор по DNA_BUSY.
  // Отложенные повторы после временных ошибок не ждёт: эти наборы остаются RUNNING
  // и ставятся в очередь следующим запуском.
  function whenIdle() {
    if (isIdle()) return Promise.resolve();
    // Таймер повтора по DNA_BUSY снят с учёта (unref): пока идёт ожидание, процесс держит этот.
    const keepAlive = setInterval(() => {}, 1000);
    return new Promise(resolve => idleWaiters.push(() => { clearInterval(keepAlive); resolve(); }));
  }
  const pendingCount = () => pending.size;
  const activity = () => ({ busy: running, progressAt });
  return { enqueueProfileMatching, enqueueAllShared, claimPendingBatch, processProfile, ensureGenotypeStore, activity, whenIdle, pendingCount };
}
