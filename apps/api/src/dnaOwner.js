// DNA ownership never derives from an administrator role.
// Persistent document marking survives replacement and profile deletion.
export const GENERAL_DOCUMENT_MIMES = ['image/jpeg','image/png','image/webp','image/gif','image/heic','application/pdf'];
function alias(value) {
  if (!/^[a-z][a-z0-9_]*$/i.test(value)) throw new Error('INVALID_ALIAS');
  return value;
}
export function dnaDocumentSql(name = 'd') {
  const a = alias(name);
  return `(${a}.is_dna is true or ${a}.dna_owner_id is not null
    or exists(select 1 from dna_profiles dp where dp.raw_file_document_id=${a}.id)
    or coalesce(${a}.mime_type,'') not in ('image/jpeg','image/png','image/webp','image/gif','image/heic','application/pdf'))`;
}
export function generalDocumentSql(name = 'd') { return 'not ' + dnaDocumentSql(name); }
export function decideDnaDocumentAccess(row, userId, action = 'file') {
  if (!row) return { allowed: false, dna: false };
  const dna = !!(row.is_dna || row.dna_owner_id || row.legacy_dna || !GENERAL_DOCUMENT_MIMES.includes(row.mime_type));
  if (!dna) return { allowed: true, dna: false };
  const owner = row.dna_owner_id || row.legacy_owner_id;
  return { allowed: !!owner && owner === userId && !row.dna_removed_at && action === 'file', dna: true };
}
export async function checkDnaDocument(db, documentId, userId, action) {
  const row = (await db.query(`select d.is_dna,d.dna_owner_id,d.dna_removed_at,d.mime_type,
    exists(select 1 from dna_profiles dp where dp.raw_file_document_id=d.id) as legacy_dna,
    (select dp.created_by from dna_profiles dp where dp.raw_file_document_id=d.id order by dp.created_at limit 1) as legacy_owner_id
    from documents d where d.id=$1`, [documentId])).rows[0];
  const result = decideDnaDocumentAccess(row, userId, action);
  if (!result.allowed) throw Object.assign(new Error('DOCUMENT_NOT_FOUND'), { status: 404 });
  return result;
}
export function ownerOnlyProfileParams(router, database) {
  router.param('profileId', async (req, res, next, id) => {
    try {
      const row = (await database().query('select id from dna_profiles where id=$1 and created_by=$2 and deleted_at is null', [id, req.user.id])).rows[0];
      if (!row) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      next();
    } catch (error) { next(error); }
  });
  router.param('matchId', async (req, res, next, id) => {
    try {
      const row = (await database().query('select m.id from dna_matches m join dna_profiles p on p.id=m.profile_id where m.id=$1 and p.created_by=$2 and p.deleted_at is null', [id, req.user.id])).rows[0];
      if (!row) return res.status(404).json({ error: 'MATCH_NOT_FOUND' });
      next();
    } catch (error) { next(error); }
  });
}
