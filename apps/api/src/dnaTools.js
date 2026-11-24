import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { sharingSql } from './dnaConsent.js';
import { grantSql, decideDisclosure } from './dnaConsentGrants.js';
import { hiddenFromStrangers, privateDisplayName } from './privacy.js';
import { ownerOnlyProfileParams } from './dnaOwner.js';
import { runDnaJob } from './dnaJobs.js';
import { estimateRelationshipKey } from './dnaMatcher.js';
import { relationKeyBetween } from './treeTools.js';
import { heavy } from './heavyLimits.js';

export const LINEAGE_CONSENT_VERSION = '2026-10-lineage-v1';
export function lineageConsentSql(alias, kind) {
  if (!/^[a-z][a-z0-9_]*$/i.test(alias) || !['y', 'mt'].includes(kind)) throw new Error('INVALID_LINEAGE_KIND');
  return `exists (select 1 from dna_lineage_consents lc where lc.profile_id=${alias}.id and lc.kind='${kind}' and lc.withdrawn_at is null)`;
}
export const normalizeHaplogroup = value => String(value || '').trim().toUpperCase();
const uuid = z.string().uuid();
const fields = { y: 'y_haplogroup', mt: 'mt_haplogroup' };

export function createDnaToolsRouter({ database = getDb, run = runDnaJob } = {}) {
  const router = Router();
  ownerOnlyProfileParams(router, database);
  async function ownTree(req) {
    uuid.parse(req.params.treeId);
    const { rows } = await database().query('select id from trees where id=$1 and owner_id=$2', [req.params.treeId, req.user.id]);
    if (!rows.length) throw Object.assign(new Error('TREE_NOT_FOUND'), { status: 404 });
  }
  const route = handler => async (req, res, next) => {
    try { await ownTree(req); await handler(req, res); }
    catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
      if (e.status && e.status < 500) return res.status(e.status).json({ error: e.message });
      next(e);
    }
  };
  router.get('/trees/:treeId/dna/lineages/:kind', route(async (req, res) => {
    const field = fields[req.params.kind];
    if (!field) return res.status(400).json({ error: 'INVALID_LINEAGE_KIND' });
    const { rows: own } = await database().query(
      `select d.id, d.testing_company, d.kit_reference, d.${field} as haplogroup,
       d.${field}_source as source, d.raw_y_called_count, d.raw_mt_called_count, (${sharingSql('d')} and ${lineageConsentSql('d', req.params.kind)}) as sharing,
       ${lineageConsentSql('d', req.params.kind)} as lineage_consent,
       ${grantSql('d', 'disclosure')} as disclosure, n.given_name, n.surname, p.sex as owner_sex
       from dna_profiles d left join persons p on p.id=d.person_id and p.deleted_at is null
       left join person_names n on n.person_id=p.id and n.is_primary=true
       where d.tree_id=$1 and d.created_by=$2 and d.deleted_at is null order by d.created_at desc`, [req.params.treeId, req.user.id]);
    const groups = [...new Set(own.filter(p => p.sharing && p.haplogroup).map(p => normalizeHaplogroup(p.haplogroup)))];
    let matches = [], truncated = false;
    if (groups.length) {
      const { rows: foreign } = await database().query(
        `select d.${field} as haplogroup, d.testing_company, ${grantSql('d', 'disclosure')} as disclosure,
         p.id as person_id, p.living_status, p.privacy_status, n.given_name, n.surname,
         t.name as tree_name, u.name as owner_name,
         (select e.date_original from events e where e.person_id=p.id and e.event_type='death' limit 1) death_date
         from dna_profiles d join trees t on t.id=d.tree_id join users u on u.id=t.owner_id
         left join persons p on p.id=d.person_id and p.deleted_at is null
         left join person_names n on n.person_id=p.id and n.is_primary=true
         where d.tree_id<>$1 and ${sharingSql('d')} and ${lineageConsentSql('d', req.params.kind)} and upper(trim(d.${field}))=any($2::text[])
         order by d.id limit 201`, [req.params.treeId, groups]);
      truncated = foreign.length > 200;
      for (const other of foreign.slice(0, 200)) {
        const ownProfiles = own.filter(p => p.sharing && normalizeHaplogroup(p.haplogroup) === normalizeHaplogroup(other.haplogroup));
        for (const mine of ownProfiles) {
          const disclose = decideDisclosure({ inMyTree: false, own: mine.disclosure, other: other.disclosure });
          matches.push({
            profileId: mine.id, haplogroup: other.haplogroup,
            person: other.person_id && hiddenFromStrangers(other) ? privateDisplayName(other.surname) : [other.given_name, other.surname].filter(Boolean).join(' ') || null,
            treeName: disclose ? other.tree_name : null, ownerName: disclose ? other.owner_name : null,
            evidence: 'SAME_REPORTED_HAPLOGROUP'
          });
        }
      }
    }
    res.json({ profiles: own.map(p => ({ id: p.id, testingCompany: p.testing_company, kitReference: p.kit_reference, person: [p.given_name, p.surname].filter(Boolean).join(' ') || null, haplogroup: p.haplogroup, source: p.source, lineageConsent: p.lineage_consent, calledMarkers: req.params.kind === 'y' ? p.raw_y_called_count : p.raw_mt_called_count, sharing: p.sharing, ownerSex: p.owner_sex || null })), matches, truncated });
  }));
  router.patch('/trees/:treeId/dna/profiles/:profileId/lineage-consent/:kind', route(async (req, res) => {
    uuid.parse(req.params.profileId);
    if (!fields[req.params.kind]) return res.status(400).json({ error: 'INVALID_LINEAGE_KIND' });
    const { enabled, version } = z.object({ enabled: z.boolean(), version: z.string().max(60).optional() }).strict().parse(req.body);
    if (enabled && version !== LINEAGE_CONSENT_VERSION) return res.status(409).json({ error: 'CONSENT_VERSION_MISMATCH' });
    const profile = (await database().query(`select d.id, ${sharingSql('d')} as sharing from dna_profiles d where d.id=$1 and d.tree_id=$2`, [req.params.profileId, req.params.treeId])).rows[0];
    if (!profile) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (enabled && !profile.sharing) return res.status(409).json({ error: 'CONSENT_REQUIRED' });
    if (enabled) await database().query(
      `insert into dna_lineage_consents(profile_id,kind,user_id,consent_version) values($1,$2,$3,$4)
       on conflict(profile_id,kind) where withdrawn_at is null do nothing`,
      [profile.id, req.params.kind, req.user.id, LINEAGE_CONSENT_VERSION]);
    else await database().query('update dna_lineage_consents set withdrawn_at=now() where profile_id=$1 and kind=$2 and withdrawn_at is null', [profile.id, req.params.kind]);
    res.json({ enabled, version: LINEAGE_CONSENT_VERSION });
  }));
  // Explicit manual comparison is restricted to the owner's current tree.
  router.post('/trees/:treeId/dna/compare', ...heavy.dnaAction, route(async (req, res) => {
    const { profileA, profileB } = z.object({ profileA: uuid, profileB: uuid }).strict().parse(req.body);
    if (profileA === profileB) return res.status(400).json({ error: 'DISTINCT_PROFILES_REQUIRED' });
    const load = async () => (await database().query(
      `select d.id, d.person_id, d.raw_file_document_id, doc.storage_path, ${sharingSql('d')} as sharing,
       ${grantSql('d', 'rights')} as rights_active, ${grantSql('d', 'storage')} as storage_active
       from dna_profiles d left join documents doc on doc.id=d.raw_file_document_id and doc.tree_id=d.tree_id and (doc.dna_owner_id is null or doc.dna_owner_id=d.created_by) and doc.dna_removed_at is null
       where d.tree_id=$1 and d.id=any($2::uuid[]) and d.created_by=$3 and d.deleted_at is null`, [req.params.treeId, [profileA, profileB], req.user.id])).rows;
    const profiles = await load();
    if (profiles.length !== 2) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (profiles.some(p => !p.sharing || !p.rights_active || !p.storage_active)) return res.status(409).json({ error: 'CONSENT_REQUIRED' });
    if (profiles.some(p => !p.storage_path)) return res.status(422).json({ error: 'RAW_FILE_NOT_FOUND' });
    const ordered = [profileA, profileB].map(id => profiles.find(p => p.id === id));
    const result = await run(ordered.map(p => p.storage_path), req.user.id, ordered.map(p => ({ documentId: p.raw_file_document_id, ownerId: req.user.id, kind: 'raw' })));
    const after = await load();
    if (after.length !== 2 || after.some(p => !p.sharing || !p.rights_active || !p.storage_active || p.raw_file_document_id !== profiles.find(o => o.id === p.id)?.raw_file_document_id)) {
      return res.status(409).json({ error: 'DNA_INPUT_CHANGED' });
    }
    // Родство для строки «По дереву / По ДНК»: оценка по сантиморганам и родство по дереву (если у обоих наборов указан
    // человек и они связаны). Только ключи перевода; связи в дереве по результату не создаются (D37). Сбой расчёта дерева
    // не ломает сравнение.
    const personA = ordered[0].person_id || null;
    const personB = ordered[1].person_id || null;
    let treeRelationKey = null;
    try { treeRelationKey = await relationKeyBetween(req.params.treeId, personA, personB); } catch { treeRelationKey = null; }
    res.set('Cache-Control', 'no-store').json({
      ...result, profileA, profileB,
      samePerson: Boolean(personA && personA === personB),
      treeRelationKey,
      dnaRelationKey: estimateRelationshipKey(result.totalCm, result.coverage)
    });
  }));
  return router;
}
export default createDnaToolsRouter();
