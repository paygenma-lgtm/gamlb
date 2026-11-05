import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import archiver from 'archiver';
import { getDb } from './db.js';
import { generalDocumentSql } from './dnaOwner.js';
import { exportGedcom } from './gedcom.js';
import { loadGedcomData } from './gedcomData.js';
import { heavy } from './heavyLimits.js';

const router = Router();

function treeId(req) { return req.params.treeId; }
async function assertTree(ownerId, id) { const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]); if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; } return rows[0]; }

router.get('/trees/:treeId/backup', ...heavy.backup, async (req, res, next) => {
  try {
    const tree = await assertTree(req.user.id, treeId(req));
    const db = getDb();

    const people = (await db.query(
      `select p.id, p.living_status, p.privacy_status, p.created_at,
              n.given_name, n.surname, n.maiden_name,
              b.date_original as birth_date, b.description as birth_place,
              d.date_original as death_date, d.description as death_place
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join events b on b.person_id = p.id and b.event_type = 'birth'
       left join events d on d.person_id = p.id and d.event_type = 'death'
       where p.tree_id = $1 and p.deleted_at is null order by n.surname, n.given_name`,
      [treeId(req)]
    )).rows;

    const relationships = (await db.query(
      'select id, from_person_id, to_person_id, relation_type from relationships where tree_id = $1 and deleted_at is null',
      [treeId(req)]
    )).rows;

    const sources = (await db.query('select * from sources where tree_id = $1 order by title', [treeId(req)])).rows;
    const citations = (await db.query(
      `select c.* from citations c join sources s on s.id = c.source_id where s.tree_id = $1`,
      [treeId(req)]
    )).rows;

    const documents = (await db.query(
      'select id, person_id, original_name, mime_type, size_bytes, storage_path, description, taken_date, created_at from documents d where d.tree_id = $1 and ' + generalDocumentSql('d'),
      [treeId(req)]
    )).rows;

    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeTreeName = (tree.name || 'gamlb').replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]+/g, '_').slice(0, 60);
    const filename = `gamlb-backup-${safeTreeName}-${dateStamp}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', err => { console.error('Backup archive error:', err); if (!res.headersSent) res.status(500); res.end(); });
    archive.pipe(res);

    const dataJson = {
      exportedAt: new Date().toISOString(),
      tree: { id: tree.id, name: tree.name, description: tree.description, visibility: tree.visibility, createdAt: tree.created_at },
      people,
      relationships,
      sources,
      citations,
      documents: documents.map(({ storage_path, ...rest }) => rest) // без внутреннего пути на диске
    };
    archive.append(JSON.stringify(dataJson, null, 2), { name: 'data.json' });

    try {
      const gedcomText = exportGedcom(await loadGedcomData(db, treeId(req)));
      archive.append(gedcomText, { name: 'tree.ged' });
    } catch (gedcomError) {
      console.error('Backup GEDCOM export failed:', gedcomError.message);
    }

    const usedNames = new Set();
    for (const doc of documents) {
      if (!fs.existsSync(doc.storage_path)) continue; // файл мог быть удалён вручную на диске — пропускаем, не роняем весь бэкап
      let entryName = doc.original_name || doc.id;
      if (usedNames.has(entryName)) entryName = `${doc.id}_${entryName}`;
      usedNames.add(entryName);
      archive.file(doc.storage_path, { name: `documents/${entryName}` });
    }

    await archive.finalize();
  } catch (e) { next(e); }
});

export default router;
