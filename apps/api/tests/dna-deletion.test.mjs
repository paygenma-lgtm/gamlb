import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deleteDnaProfile, finalizeDnaReplacement } from '../src/dna.js';
import { deleteAccount } from '../src/account.js';

async function gone(file) { await assert.rejects(fs.access(file), /ENOENT/); }
async function present(file) { await fs.access(file); }
function cache(dir, profile, doc) { return path.join(dir, `geno-protected-v1-g2-${profile}-${doc}.enc`); }
async function makeCache(dir, profile, doc) { const genotype=cache(dir,profile,doc), invalid=`${genotype}.invalid-1.enc`; await fs.writeFile(genotype,'cache'); await fs.writeFile(invalid,'quarantine'); return { genotype, invalid }; }

test('DELETE profile route cleanup logic removes the route-returned cache and quarantine', async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gamlb-route-delete-'));
  try { const f=await makeCache(dir,'profile-1','doc-1'); const dbClient={ async query(sql){ if(sql.includes('select id,raw_file_document_id')) return { rows:[{id:'profile-1',raw_file_document_id:'doc-1',genotype_path:f.genotype}] }; return { rows:[], rowCount:1 }; } }; await deleteDnaProfile({ transaction: async work => work(dbClient), profileId:'profile-1', treeIdValue:'tree-1', userId:'user-1' }); await gone(f.genotype); await gone(f.invalid); }
  finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('DELETE profile regression fails when transaction returns true instead of genotypePath', async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gamlb-route-mutation-'));
  try { const f=await makeCache(dir,'profile-mutation','doc-mutation'); await deleteDnaProfile({ transaction: async () => true, profileId:'profile-mutation', treeIdValue:'tree-1', userId:'user-1' }); await present(f.genotype); await present(f.invalid); await deleteDnaProfile({ transaction: async () => ({ genotypePath:f.genotype }), profileId:'profile-mutation', treeIdValue:'tree-1', userId:'user-1' }); await gone(f.genotype); await gone(f.invalid); }
  finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('replacement route cleanup logic removes the previous cache and quarantine', async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gamlb-replace-'));
  try { const old=await makeCache(dir,'profile-2','doc-old'); await finalizeDnaReplacement(old.genotype); await gone(old.genotype); await gone(old.invalid); }
  finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('deleteAccount removes document storage and genotype cache when raw document is null', async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gamlb-account-delete-'));
  try {
    const storagePath=path.join(dir,'photo-or-dna-raw.enc'); await fs.writeFile(storagePath,'document');
    const f=await makeCache(dir,'profile-3','doc-missing');
    let profileQueryParams; const db={ async query(sql, params) {
      if (sql.includes('select d.storage_path')) return { rows: [{ storage_path: storagePath }] };
      if (sql.includes('select p.genotype_path')) { assert.match(sql, /join trees t on t.id = p.tree_id/); profileQueryParams = params; return { rows: [{ genotype_path: f.genotype }] }; }
      if (sql.includes('delete from users')) return { rowCount: 1, rows: [] };
      return { rows: [{}], rowCount: 0 };
    }};
    const result=await deleteAccount(db,'user-1',{ uploadDir: dir });
    await gone(storagePath); await gone(f.genotype); await gone(f.invalid); assert.equal(result.filesRemoved,3); assert.deepEqual(profileQueryParams, ['user-1']);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});





