const fs=require("fs"); const [file,maxName]=process.argv.slice(2); const N=parseInt(maxName||"14");
const v=JSON.parse(fs.readFileSync(file,"utf8")); const cards=v.personCards; const byId=new Map(cards.map(c=>[String(c.id),c]));
const nm=c=>c.n.replace(/,? #\d+.*$/,"").replace(/\s*\(.*\)$/,"").slice(0,N)+(c.p?"*":"")+(c.gh!=null?"~gh":"");
const rows=[...new Set(cards.map(c=>c.r.t))].sort((a,b)=>a-b);
console.log(`# ${file.split("/").pop()} root=${nm(byId.get(String(v.rootIndividualID)))} cards=${cards.length}`);
for (const t of rows) { const row=cards.filter(c=>c.r.t===t).sort((a,b)=>a.r.l-b.r.l); let s=`row ${t}: `; let prev=null; for (const c of row){ if(prev) s+=` <${c.r.l-prev.r.r}> `; s+=nm(c)+"@"+c.r.l; prev=c; } console.log(s); }
for (const f of v.familyConnectors) { const h=f.h!=null&&byId.get(String(f.h)), w=f.w!=null&&byId.get(String(f.w)); const kids=(f.c||[]).map(id=>byId.get(String(id))).filter(Boolean); const ys=[...new Set((f.l||[]).filter(l=>l.sy===l.ey&&!l.r).map(l=>l.sy))]; const dash=(f.l||[]).some(l=>l.dash); console.log(`  fam ${f.s}${dash?" DASHED":""} ${h?nm(h):"—"} + ${w?nm(w):"—"} -> [${kids.map(nm).join(", ")}] ys=${ys.join(",")}`); }
