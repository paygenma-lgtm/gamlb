import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startDnaTestKms } from './helpers/dnaTestKms.mjs';
import { writeEncryptedFile } from '../src/dnaVault.js';
import { createDnaQueue } from '../src/dnaQueue.js';
import { buildProtectedGenotypeStore } from '../src/dnaProtectedGenotypes.js';
import { GENOTYPE_VERSION } from '../src/dnaGenotypes.js';

test('corrupt and obsolete caches rebuild from authenticated source; KMS outage preserves cache', async t => {
  const kms=await startDnaTestKms();t.after(()=>kms.close());
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gamlb-cache-recovery-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const profile={id:'kit',raw_file_document_id:'doc',created_by:'owner',tree_id:'tree'};
  const context={documentId:'doc',ownerId:'owner',kind:'raw'};
  const raw=path.join(dir,'source.enc');
  await writeEncryptedFile(raw,Buffer.from('# build37\nrs1,1,100,AA\n'),context);
  const db={async query(sql){return {rows:sql.includes('select storage_path')?[{storage_path:raw}]:[]}}};
  let builds=0;
  const queue=createDnaQueue({database:()=>db,task:async data=>{builds++;return buildProtectedGenotypeStore(data.rawPath,data.outPath,data.context)}});
  const first=await queue.ensureGenotypeStore(profile);
  const valid=await fs.readFile(first.path);
  const corrupt=Buffer.from(valid);corrupt[corrupt.length-1]^=1;await fs.writeFile(first.path,corrupt);
  await queue.ensureGenotypeStore(profile);assert.equal(builds,2);
  assert.equal((await fs.readdir(dir)).filter(n=>n.includes('.invalid-')).length,1);
  const before=await fs.readdir(dir);kms.setAvailable(false);
  await assert.rejects(queue.ensureGenotypeStore(profile),/DNA_KMS_UNAVAILABLE/);
  assert.deepEqual(await fs.readdir(dir),before);assert.equal(builds,2);kms.setAvailable(true);
  // Simulate an older metadata format in the current slot, without overwriting source data.
  await fs.rename(first.path,first.path+'.previous.enc');
  const json=Buffer.from(JSON.stringify({version:GENOTYPE_VERSION-1,rawFileDocumentId:'doc',snpCount:0}));
  const payload=Buffer.alloc(4+json.length);payload.writeUInt32BE(json.length);json.copy(payload,4);
  await writeEncryptedFile(first.path,payload,{...context,kind:'genotypes'});
  await queue.ensureGenotypeStore(profile);assert.equal(builds,3);
  assert.equal((await fs.readdir(dir)).filter(n=>n.includes('.invalid-')).length,2);
  assert.ok(first.path.includes('-g'+GENOTYPE_VERSION+'-'));
  assert.equal((await fs.readFile(raw)).subarray(0,9).toString(),'GAMLBDNA1');
});
