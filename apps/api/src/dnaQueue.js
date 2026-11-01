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

export function createDnaQueue({ database = getDb, transaction = withTransaction, task = runDnaTask, activeConsent = defaultHasActiveConsent, readCache = readCacheMetadata } = {}) {
  const hasActiveConsent = activeConsent;
  const pending = new Set();
  const failures = new Map();
  let running = false, retryTimer = null;
  async function permitted(client, ids) {
    return (await client.query(`select d.id, d.raw_file_document_id from dna_profiles d where d.id=any($1::uuid[])
      and ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')}`, [ids])).rows;
  }
  async function ensureGenotypeStore(profile) {
    if (!profile.raw_file_document_id) return null;
    const doc = (await database().query('select storage_path,stored_name from documents where id=$1 and tree_id=$2 and (dna_owner_id is null or dna_owner_id=$3) and dna_removed_at is null', [profile.raw_file_document_id, profile.tree_id, profile.created_by])).rows[0];
    if (!doc) return null;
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
    if (!meta || meta.version !== GENOTYPE_VERSION || meta.rawFileDocumentId !== profile.raw_file_document_id) {
      try { meta = await task({ task: 'build', rawPath: doc.storage_path, outPath: output, rawFileDocumentId: profile.raw_file_document_id, context }); }
      catch (error) {
        if (error.message === 'DNA_BUSY') throw error;
        const errorCode = /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'DNA_SOURCE_UNREADABLE';
        if (failures.size >= 1000) failures.delete(failures.keys().next().value);
        failures.set(output, { errorCode, retryAfter: Date.now() + 600000 });
        throw Object.assign(new Error(errorCode), { status: 422 });
      }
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
    const profile = (await database().query(`select d.*, n.given_name, n.surname from dna_profiles d
      left join persons p on p.id=d.person_id and p.deleted_at is null
      left join person_names n on n.person_id=p.id and n.is_primary=true where d.id=$1`, [profileId])).rows[0];
    if (!profile) return;
    if (profile.share_for_matching !== true || !(await hasActiveConsent(profile.id)) || !(await permitted(database(), [profile.id])).length) {
      await database().query('update dna_profiles set match_status=$1 where id=$2', ['NOT_SHARED', profileId]); return;
    }
    await database().query('update dna_profiles set match_status=$1 where id=$2', ['RUNNING', profileId]);
    const mine = await ensureGenotypeStore(profile);
    if (!mine) { await database().query('update dna_profiles set match_status=$1 where id=$2', ['NO_DATA', profileId]); return; }
    const others = (await database().query(`select d.*, n.given_name, n.surname from dna_profiles d
      left join persons p on p.id=d.person_id and p.deleted_at is null
      left join person_names n on n.person_id=p.id and n.is_primary=true
      where d.id<>$1 and ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')} and d.raw_file_document_id is not null`, [profileId])).rows;
    let found = 0, skipped = 0;
    for (const other of others) {
      let result;
      try {
        const theirs = await ensureGenotypeStore(other);
        if (!theirs) { skipped++; continue; }
        result = await task({ task: 'compareStores', paths: [mine.path, theirs.path], contexts: [mine.context, theirs.context] });
      } catch (e) {
        if (e.message === 'DNA_BUSY') throw e;
        skipped++;
        // An invalid peer must not interrupt or hide unrelated comparisons.
        await database().query('update dna_profiles set match_status=$1 where id=$2', ['INPUT_UNAVAILABLE', other.id]);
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
    await database().query('update dna_profiles set match_status=$1 where id=$2', ['DONE:' + found + (skipped ? ';SKIPPED:' + skipped : ''), profileId]);
  }
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (pending.size) {
        const id = pending.values().next().value; pending.delete(id);
        try { await processProfile(id); }
        catch (e) {
          if (e.message === 'DNA_BUSY') {
            pending.add(id);
            retryTimer = setTimeout(() => { retryTimer = null; drain(); }, 1000);
            retryTimer.unref?.(); break;
          }
          const state = ['UNKNOWN_BUILD','UNSUPPORTED_BUILD','DNA_LEGACY_REUPLOAD_REQUIRED'].includes(e.message) ? e.message : 'FAILED';
          await database().query('update dna_profiles set match_status=$1 where id=$2', [state, id]);
        }
      }
    } finally { running = false; }
  }
  function enqueueProfileMatching(id) { pending.add(id); if (!retryTimer) void drain().catch(e => console.error('[dna] queue failure:', e.code || 'QUEUE_FAILED')); }
  async function enqueueAllShared() {
    const { rows } = await database().query(`select d.id from dna_profiles d where ${sharingSql('d')} and ${grantSql('d', 'rights')} and ${grantSql('d', 'storage')} and d.raw_file_document_id is not null`);
    rows.forEach(row => enqueueProfileMatching(row.id)); return rows.length;
  }
  return { enqueueProfileMatching, enqueueAllShared, processProfile, ensureGenotypeStore };
}
const queue = createDnaQueue();
export const enqueueProfileMatching = queue.enqueueProfileMatching;
export const enqueueAllShared = queue.enqueueAllShared;
