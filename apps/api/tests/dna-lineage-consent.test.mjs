import { test } from 'node:test';
// Migration filename follows D69 rename: 037_dna_lineages.sql.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import { createDnaToolsRouter, lineageConsentSql } from '../src/dnaTools.js';
const TREE='10000000-0000-4000-8000-000000000001', PROFILE='20000000-0000-4000-8000-000000000001';
test('lineage SQL accepts only known kind and safe alias', () => {
  assert.match(lineageConsentSql('d','mt'), /lc.kind='mt'/);
  assert.throws(()=>lineageConsentSql('d;drop','mt')); assert.throws(()=>lineageConsentSql('d','bad'));
});
test('migration only adds schema and never grants legacy lineage consent', () => {
  const sql=readFileSync(new URL('../data/migrations/037_dna_lineages.sql',import.meta.url),'utf8').split('\n').filter(s=>!s.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(sql,/(^|;)\s*(update|delete|insert|drop|truncate)\b/i);
  assert.match(sql,/create table if not exists dna_lineage_consents/);
});
test('new lineage consent requires version and general matching; withdrawal does not', async t => {
  let general=true; const writes=[];
  const db={async query(sql,values){
    if(sql.startsWith('select id from dna_profiles'))return {rows:[{id:PROFILE}]};
    if(sql.startsWith('select id from trees'))return {rows:[{id:TREE}]};
    if(sql.includes('where d.id=$1 and d.tree_id=$2'))return {rows:[{id:PROFILE,sharing:general}]};
    writes.push({sql,values}); return {rows:[],rowCount:1};
  }};
  const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={id:'owner'};next()});
  app.use(createDnaToolsRouter({database:()=>db}));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}));
  const url='http://127.0.0.1:'+server.address().port+'/trees/'+TREE+'/dna/profiles/'+PROFILE+'/lineage-consent/mt';
  const patch=body=>fetch(url,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await patch({enabled:true,version:'old'})).status,409);assert.equal(writes.length,0);
  assert.equal((await patch({enabled:true,version:'2026-10-lineage-v1'})).status,200);
  assert.match(writes[0].sql,/insert into dna_lineage_consents/);
  general=false;
  assert.equal((await patch({enabled:true,version:'2026-10-lineage-v1'})).status,409);
  assert.equal((await patch({enabled:false})).status,200);assert.match(writes[1].sql,/withdrawn_at=now/);
});
