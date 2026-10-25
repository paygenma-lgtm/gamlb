import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {decideDnaDocumentAccess,checkDnaDocument,dnaDocumentSql,generalDocumentSql,ownerOnlyProfileParams} from '../src/dnaOwner.js';
const owner='owner-user',admin='different-admin',kit='20000000-0000-4000-8000-000000000001';
test('DNA access requires the actual owner, never an administrator role',()=>{
  const row={is_dna:true,dna_owner_id:owner,mime_type:'application/octet-stream'};
  assert.deepEqual(decideDnaDocumentAccess(row,owner,'file'),{allowed:true,dna:true});
  for(const id of [admin,'member','guest',null])assert.equal(decideDnaDocumentAccess(row,id,'file').allowed,false);
});
test('persistent marking protects files after profile replacement or removal',()=>{
  const orphan={is_dna:true,dna_owner_id:owner,legacy_dna:false,mime_type:'image/png'};
  assert.equal(decideDnaDocumentAccess(orphan,admin,'file').allowed,false);
  assert.equal(decideDnaDocumentAccess(orphan,owner,'file').allowed,true);
});
test('legacy source uses its recorded creator; an unowned raw file fails closed',()=>{
  const row={legacy_dna:true,legacy_owner_id:owner,mime_type:'text/plain'};
  assert.equal(decideDnaDocumentAccess(row,owner,'file').allowed,true);
  assert.equal(decideDnaDocumentAccess(row,admin,'file').allowed,false);
  assert.equal(decideDnaDocumentAccess({mime_type:'text/plain'},owner,'file').allowed,false);
});
test('DNA cannot pass generic thumbnail, OCR, avatar, edit or delete routes',()=>{
  const row={is_dna:true,dna_owner_id:owner,mime_type:'image/png'};
  for(const action of ['thumbnail','ocr','generic','avatar','delete','patch'])assert.equal(decideDnaDocumentAccess(row,owner,action).allowed,false);
  assert.equal(decideDnaDocumentAccess({...row,dna_removed_at:new Date()},owner,'file').allowed,false);
  assert.deepEqual(decideDnaDocumentAccess({mime_type:'image/jpeg'},owner,'generic'),{allowed:true,dna:false});
});
test('SQL policy covers persistent flags, legacy links and raw MIME formats',()=>{
  const sql=dnaDocumentSql('d');
  for(const re of [/d.is_dna is true/,/d.dna_owner_id is not null/,/dna_profiles/,/mime_type/])assert.match(sql,re);
  assert.equal(generalDocumentSql('d'),'not '+sql);assert.throws(()=>dnaDocumentSql('d;drop'));
});
test('document guard rejects a non-owner without returning source data',async()=>{
  const db={query:async()=>({rows:[{is_dna:true,dna_owner_id:owner,mime_type:'text/plain'}]})};
  await assert.rejects(checkDnaDocument(db,kit,admin,'file'),e=>e.status===404);
  assert.deepEqual(await checkDnaDocument(db,kit,owner,'file'),{allowed:true,dna:true});
});
test('administrator profile reads, uploads and deletes stop before handlers',async t=>{
  let reached=0;
  const app=express();app.use((req,res,next)=>{req.user={id:req.headers['x-test-owner']==='yes'?owner:admin,role:'admin'};next()});
  const router=express.Router();
  ownerOnlyProfileParams(router,()=>({query:async(sql,values)=>({rows:values[1]===owner?[{id:kit}]:[]})}));
  router.route('/profiles/:profileId').get((req,res)=>{reached++;res.json({ok:true})}).post((req,res)=>{reached++;res.json({ok:true})}).delete((req,res)=>{reached++;res.json({ok:true})});
  app.use(router);
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}));
  const url='http://127.0.0.1:'+server.address().port+'/profiles/'+kit;
  for(const method of ['GET','POST','DELETE'])assert.equal((await fetch(url,{method})).status,404);
  assert.equal(reached,0);
  assert.equal((await fetch(url,{headers:{'x-test-owner':'yes'}})).status,200);assert.equal(reached,1);
});

test('real upload route rechecks locked ownership and preserves a committed source after metadata failure', async t => {
  const { startDnaTestKms } = await import('./helpers/dnaTestKms.mjs');
  const kms = await startDnaTestKms(); t.after(() => kms.close());
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const pg = (await import('pg')).default;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-owner-'));
  process.env.UPLOAD_DIR = dir;
  process.env.DATABASE_URL ||= 'postgres://synthetic-unused';
  const oldQuery = pg.Pool.prototype.query, oldConnect = pg.Pool.prototype.connect;
  let removed = true, inserted = 0, commits = 0;
  pg.Pool.prototype.query = async function(sql) {
    if (sql.includes('update dna_profiles set raw_vendor')) throw Error('SYNTHETIC_METADATA_FAILURE');
    if (sql.includes('from dna_consent_grants')) return { rows: [] };
    return { rows: [{ id: kit, person_id: null, created_by: owner }] };
  };
  pg.Pool.prototype.connect = async function() {
    return {
      release() {},
      async query(sql, values) {
        if (sql.includes('for update')) {
          assert.match(sql, /created_by=\$2 and deleted_at is null/);
          assert.deepEqual(values, [kit, owner]);
          return { rows: removed ? [] : [{id: kit, raw_file_document_id: null}] };
        }
        if (sql.includes('insert into documents')) { inserted++; return {rows:[{id:values[0]}]}; }
        if (sql === 'commit') commits++;
        return {rows:[]};
      }
    };
  };
  const {default: router} = await import('../src/dna.js');
  const {DNA_CONSENT_VERSION} = await import('../src/dnaConsent.js');
  const app = express();
  app.use((req,res,next)=>{req.user={id:owner};next()});
  app.use(router);
  app.use((err,req,res,next)=>res.status(err.status || 500).json({error:err.message}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{
    server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
    pg.Pool.prototype.query=oldQuery; pg.Pool.prototype.connect=oldConnect;
    await fs.rm(dir,{recursive:true,force:true});
  });
  const send = (withConsent = true) => {
    const form = new FormData();
    form.set('file',new Blob(['# synthetic invalid DNA fixture']), 'synthetic.txt');
    if (withConsent) { form.set('rights','true');form.set('storage','true');form.set('consentVersion',DNA_CONSENT_VERSION); }
    return fetch('http://127.0.0.1:'+server.address().port+'/trees/'+kit+'/dna/profiles/'+kit+'/file',{method:'POST',body:form});
  };
  assert.equal((await send(false)).status,409);
  assert.equal(inserted,0);
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal((await send()).status,404);
  assert.equal(inserted,0); assert.equal(commits,0);
  assert.deepEqual(await fs.readdir(dir),[]);
  removed=false;
  assert.equal((await send()).status,500);
  assert.equal(inserted,1); assert.equal(commits,1);
  assert.equal((await fs.readdir(dir)).length,1);
});
