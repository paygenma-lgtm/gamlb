// Only a dedicated synthetic PostgreSQL database; never gamlb_test or production.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import express from 'express';
import { DNA_MATCH_ALGORITHM_VERSION } from '../src/dnaMatcher.js';

const target = new URL(process.env.DATABASE_URL || 'postgres://invalid/');
if (!['localhost','127.0.0.1'].includes(target.hostname) || target.port !== '55439' || target.pathname !== '/gamlb_dna_audit_test' || target.username !== 'dna_audit') {
  throw Error('Use only the isolated localhost:55439/gamlb_dna_audit_test database');
}
const { startDnaTestKms } = await import('../tests/helpers/dnaTestKms.mjs');
const kms = await startDnaTestKms();
const { readEncryptedFile } = await import('../src/dnaVault.js');
const tempRoot = path.resolve(os.tmpdir());
const uploadDir = await fs.mkdtemp(path.join(tempRoot, 'gamlb-dna-pg-'));
process.env.UPLOAD_DIR = uploadDir;
const { getDb } = await import('../src/db.js');
const { default: genealogy } = await import('../src/genealogy.js');
const { default: dna } = await import('../src/dna.js');
const { default: tools } = await import('../src/dnaTools.js');
const { default: backup } = await import('../src/backup.js');
const { default: admin } = await import('../src/admin.js');
const { readMediaStats } = await import('../src/adminMedia.js');
const { DNA_CONSENT_VERSION } = await import('../src/dnaConsent.js');
const db = getDb(), owner = {id:crypto.randomUUID(),role:'user'}, outsider={id:crypto.randomUUID(),role:'user'}, administrator={id:crypto.randomUUID(),role:'admin'};
let actor=owner, checks=0, server;
function check(label, value) { assert.ok(value,label); checks++; console.log('PASS '+label); }
const app=express();app.use(express.json());
app.use((req,res,next)=>{req.user=actor;next()});
app.use('/api',genealogy);app.use('/api',dna);app.use('/api',tools);app.use('/api',backup);app.use('/api/admin',admin);
app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}));
function zipEntries(bytes) {
  let end=-1;
  for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(bytes.readUInt32LE(p)===0x06054b50){end=p;break}
  assert.ok(end>=0,'ZIP central directory');
  const entries=new Map(); let p=bytes.readUInt32LE(end+16);
  for(let i=0;i<bytes.readUInt16LE(end+10);i++){
    assert.equal(bytes.readUInt32LE(p),0x02014b50);
    const method=bytes.readUInt16LE(p+10), size=bytes.readUInt32LE(p+20),nl=bytes.readUInt16LE(p+28),xl=bytes.readUInt16LE(p+30),cl=bytes.readUInt16LE(p+32),local=bytes.readUInt32LE(p+42);
    const name=bytes.subarray(p+46,p+46+nl).toString();
    const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
    const data=bytes.subarray(start,start+size);
    entries.set(name,method===8?inflateRawSync(data):data);
    p+=46+nl+xl+cl;
  }
  return entries;
}
try {
  check('isolated database verified',(await db.query('select current_database() as name')).rows[0].name==='gamlb_dna_audit_test');
  for(const user of [owner,outsider,administrator])await db.query('insert into users(id,email,name,role) values($1,$2,$3,$4)',[user.id,user.id+'@synthetic.invalid','Synthetic DNA '+user.role,user.role]);
  const tree=(await db.query("insert into trees(owner_id,name) values($1,'Synthetic DNA owner audit') returning id",[owner.id])).rows[0].id;
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  const req=(route,method='GET',body)=>fetch(base+route,{method,headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  let response=await req('/trees/'+tree+'/dna/profiles','POST',{testingCompany:'Synthetic'});
  check('owner creates kit',response.status===201);
  const kit=(await response.json()).profile.id, kitRoute='/trees/'+tree+'/dna/profiles/'+kit;
  const marker='# synthetic fixture; build 37\n'+Array.from({length:710},(_,i)=>'rs'+(1000+i)+'\t1\t'+(1000000+i*150000)+'\tAA').join('\n')+'\n';
  const upload=async(route=kitRoute)=> {
    const form=new FormData();form.set('file',new Blob([marker]),'synthetic-dna-private.txt');
    form.set('rights','true');form.set('storage','true');form.set('consentVersion',DNA_CONSENT_VERSION);
    const result=await fetch(base+route+'/file',{method:'POST',body:form});
    assert.equal(result.status,201,await result.clone().text());
    return (await result.json()).documentId;
  };
  const first=await upload();check('owner uploads raw source',!!first);
  const firstDoc=(await db.query('select storage_path from documents where id=$1',[first])).rows[0];
  const ciphertext=await fs.readFile(firstDoc.storage_path);
  check('disk contains authenticated envelope, not raw DNA',ciphertext.subarray(0,9).toString()==='GAMLBDNA1'&&!ciphertext.includes(Buffer.from(marker)));
  check('upload creates no plaintext sidecars',(await fs.readdir(uploadDir)).every(name=>name.endsWith('.enc')));
  const download=id=>'/trees/'+tree+'/documents/'+id+'/file';
  response=await req(download(first));
  check('owner downloads source',response.status===200 && await response.text()===marker);
  kms.setAvailable(false);
  const unavailable=await req(download(first));
  check('KMS outage blocks plaintext download',unavailable.status===503 && !(await unavailable.text()).includes(marker));
  kms.setAvailable(true);
  const corrupt=Buffer.from(ciphertext);corrupt[corrupt.length-1]^=1;
  await fs.writeFile(firstDoc.storage_path,corrupt);
  const tampered=await req(download(first));
  check('tampered ciphertext never returns raw DNA',tampered.status===422 && !(await tampered.text()).includes(marker));
  await fs.writeFile(firstDoc.storage_path,ciphertext);
  check('DNA download is no-store attachment',response.headers.get('cache-control').includes('no-store')&&response.headers.get('content-disposition').startsWith('attachment'));
  for(const other of [outsider,administrator]){
    actor=other;
    check(other.role+' cannot download DNA',(await req(download(first))).status===404);
    check(other.role+' cannot modify kit',(await req(kitRoute,'PATCH',{notes:'forbidden'})).status===404);
    check(other.role+' cannot delete kit',(await req(kitRoute,'DELETE')).status===404);
    const before=await fs.readdir(uploadDir);
    const form=new FormData();form.set('file',new Blob([marker]),'forbidden.txt');
    check(other.role+' cannot upload to kit',(await fetch(base+kitRoute+'/file',{method:'POST',body:form})).status===404);
    check(other.role+' upload rejected before filesystem write',JSON.stringify(before)===JSON.stringify(await fs.readdir(uploadDir)));
  }
  actor=owner;
  for(const [suffix,method] of [['/thumbnail','GET'],['/ocr','POST'],['','PATCH'],['','DELETE']]){
    const r=await req('/trees/'+tree+'/documents/'+first+suffix,method,method==='PATCH'?{description:'forbidden'}:undefined);
    check('DNA generic route denied '+method+' '+suffix,r.status===404);
  }
  const publicPath=path.join(uploadDir,'synthetic-public.png');await fs.writeFile(publicPath,'SYNTHETIC_PUBLIC_DOCUMENT');
  const publicDoc=(await db.query("insert into documents(tree_id,original_name,stored_name,mime_type,size_bytes,storage_path) values($1,'synthetic-public.png','synthetic-public.png','image/png',25,$2) returning id",[tree,publicPath])).rows[0].id;
  response=await req('/trees/'+tree+'/documents');
  const list=(await response.json()).documents;
  check('general list includes ordinary document and excludes DNA',list.some(d=>d.id===publicDoc)&&!list.some(d=>d.id===first));
  const beforeStats=await readMediaStats(db);
  check('admin stats query succeeds',beforeStats!==null);
  actor=administrator;response=await req('/admin/media?limit=100');
  const media=await response.json();
  check('admin media route works',response.status===200);
  check('admin media excludes DNA',media.files.some(d=>d.id===publicDoc)&&!media.files.some(d=>d.id===first));
  actor=owner;
  response=await req('/trees/'+tree+'/backup');check('backup route works',response.status===200);
  const entries=zipEntries(Buffer.from(await response.arrayBuffer()));
  const exported=JSON.parse(entries.get('data.json').toString());
  check('backup manifest excludes DNA',exported.documents.some(d=>d.id===publicDoc)&&!exported.documents.some(d=>d.id===first));
  check('backup bytes exclude raw DNA',[...entries.values()].every(b=>!b.includes(Buffer.from(marker))));
  const second=await upload();check('replacement gets a different document',second!==first);
  check('old source inaccessible after replacement',(await req(download(first))).status===404);
  check('new source remains accessible',(await req(download(second))).status===200);
  const previous=(await db.query('select is_dna,dna_owner_id,dna_removed_at from documents where id=$1',[first])).rows[0];
  check('old source retains ownership and removal marker',previous.is_dna&&previous.dna_owner_id===owner.id&&previous.dna_removed_at);
  const afterStats=await readMediaStats(db);
  check('admin media stats unchanged by another DNA upload',JSON.stringify(beforeStats)===JSON.stringify(afterStats));
  response=await req('/trees/'+tree+'/dna/profiles','POST',{testingCompany:'Synthetic pair'});
  const pairedKit=(await response.json()).profile.id;
  await upload('/trees/'+tree+'/dna/profiles/'+pairedKit);
  const compareRoute='/trees/'+tree+'/dna/compare', pair={profileA:kit,profileB:pairedKit};
  check('comparison requires consent',(await req(compareRoute,'POST',pair)).status===409);
  for(const id of [kit,pairedKit]){
    await db.query('insert into dna_consents(profile_id,user_id,consent_version) values($1,$2,$3)',[id,owner.id,DNA_CONSENT_VERSION]);
    await db.query('update dna_profiles set share_for_matching=true where id=$1',[id]);
  }
  response=await req(compareRoute,'POST',pair);const compared=await response.json();
  assert.equal(response.status,200,JSON.stringify(compared));
  check('real worker comparison with PostgreSQL succeeds',true);
  check('comparison reports declared build and candidate method',compared.genomeBuild==='37'&&compared.method==='HIR_STITCH_V3');
  check('comparison returns synthetic candidate segment',compared.segments.length>0);
  check('comparison response contains no filesystem paths',!JSON.stringify(compared).includes(uploadDir));
  const { createDnaQueue } = await import('../src/dnaQueue.js');
  await createDnaQueue().processProfile(kit);
  const auto=(await db.query(`select profile_id,matched_profile_id from dna_matches where is_auto and algorithm_version=${DNA_MATCH_ALGORITHM_VERSION} and ((profile_id=$1 and matched_profile_id=$2) or (profile_id=$2 and matched_profile_id=$1))`,[kit,pairedKit])).rows;
  check('real PostgreSQL automatic queue publishes both directions',auto.length===2);
  const caches=(await db.query('select genotype_path from dna_profiles where id=any($1::uuid[])',[[kit,pairedKit]])).rows;
  for(const cache of caches) {
    const bytes=await fs.readFile(cache.genotype_path);
    check('automatic queue stores encrypted genotype cache',cache.genotype_path.endsWith('.enc') && bytes.subarray(0,9).toString()==='GAMLBDNA1' && !bytes.includes(Buffer.from(marker)));
  }
  actor=administrator;check('admin cannot compare owner sources',(await req(compareRoute,'POST',pair)).status===404);actor=owner;
  const lineage=await req('/trees/'+tree+'/dna/lineages/mt');
  check('mtDNA SQL route succeeds',lineage.status===200);
  const orphan=(await db.query("insert into documents(tree_id,original_name,stored_name,mime_type,size_bytes,storage_path) values($1,'orphan.txt','orphan.txt','text/plain',1,$2) returning id",[tree,publicPath])).rows[0].id;
  check('unowned orphan raw source fails closed',(await req(download(orphan))).status===404);
  response=await req(kitRoute,'DELETE');check('owner removes kit',response.status===204);
  check('removed source is inaccessible to owner',(await req(download(second))).status===404);
  const profiles=(await (await req('/trees/'+tree+'/dna/profiles')).json()).profiles;
  check('removed kit absent from own list',!profiles.some(p=>p.id===kit));
  const stored=(await db.query('select storage_path from documents where id=$1',[second])).rows[0];
  check('soft deletion preserves bytes',(await readEncryptedFile(stored.storage_path,{documentId:second,ownerId:owner.id,kind:'raw'})).toString()===marker);
  console.log('PASS total='+checks);
} catch(error) {
  console.error('FAIL',error.stack);process.exitCode=1;
} finally {
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await db.end();
  await kms.close();
  // This directory was created above for this run and contains only synthetic fixtures.
  if(path.dirname(path.resolve(uploadDir))!==tempRoot||!path.basename(uploadDir).startsWith('gamlb-dna-pg-'))throw Error('UNSAFE_TEST_CLEANUP_PATH');
  await fs.rm(uploadDir,{recursive:true,force:true});
}
