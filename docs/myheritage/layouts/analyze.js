// Analyze saved MyHeritage layouts: rows, gaps, centering, multi-marriage, pruning, singles
const fs=require("fs"); const dir=process.argv[2]; const files=fs.readdirSync(dir).filter(f=>f.endsWith(".json")).sort();
const W=220, H=102;
for (const f of files) {
  const v=JSON.parse(fs.readFileSync(dir+"/"+f,"utf8")); const cards=v.personCards; const fams=v.familyConnectors;
  const byId=new Map(cards.map(c=>[String(c.id),c]));
  const rows=[...new Set(cards.map(c=>c.r.t))].sort((a,b)=>a-b);
  const widths=new Set(cards.map(c=>(c.r.r-c.r.l)+"x"+(c.r.b-c.r.t)));
  const out=[`\n=== ${f} root=${v.rootIndividualID} cards=${cards.length} fams=${fams.length} rows=${rows.join(",")} sizes=${[...widths].join(",")} bbox=${JSON.stringify(v.boundingRect)}`];
  // gaps within rows
  const gapSet={};
  for (const t of rows) { const row=cards.filter(c=>c.r.t===t).sort((a,b)=>a.r.l-b.r.l); for (let i=1;i<row.length;i++){ const g=Math.round((row[i].r.l-row[i-1].r.r)*10)/10; gapSet[g]=(gapSet[g]||0)+1; } out.push(`row t=${t}: n=${row.length} first.l=${row[0].r.l} last.r=${row[row.length-1].r.r}`); }
  out.push("gaps in rows (gap:count): "+Object.entries(gapSet).sort((a,b)=>a[0]-b[0]).map(([g,c])=>g+":"+c).join("  "));
  // families: spouse line y, vertical, bus y, centering
  for (const fm of fams) {
    const h=fm.h!=null?byId.get(String(fm.h)):null, w=fm.w!=null?byId.get(String(fm.w)):null; const kids=(fm.c||[]).map(String).map(id=>byId.get(id)).filter(Boolean);
    const lines=fm.l||[]; const horiz=lines.filter(l=>l.sy===l.ey && !l.r); const vert=lines.filter(l=>l.sx===l.ex && !l.r); const arcs=lines.filter(l=>l.r);
    const ys=[...new Set(horiz.map(l=>l.sy))];
    let desc=`fam ${fm.ID} s=${fm.s} h=${h?h.n.slice(0,22):"-"}@${h?h.r.l:"-"} w=${w?w.n.slice(0,22):"-"}@${w?w.r.l:"-"} kids=${kids.length}`;
    if (h&&w) desc+=` spouseGap=${w.r.l-h.r.r} coupleCenter=${(h.r.l+w.r.r)/2}`;
    if (h&&!w) desc+=` SINGLE-PARENT(h) center=${h.r.l+110}`; if (w&&!h) desc+=` SINGLE-PARENT(w) center=${w.r.l+110}`;
    const t=(h||w)?(h||w).r.t:null; desc+=` horizYs=${ys.map(y=>y+(t!=null?"(t+"+(y-t)+")":"")).join(",")}`;
    if (kids.length){ const kl=Math.min(...kids.map(k=>k.r.l)), kr=Math.max(...kids.map(k=>k.r.r)); desc+=` kidsBlock=[${kl},${kr}] center=${(kl+kr)/2} kidsRowT=${kids[0].r.t}`; const bus=horiz.find(l=>l.sy===kids[0].r.t-43); if(bus) desc+=` bus=[${bus.sx},${bus.ex}]@${bus.sy}`; const drops=vert.filter(l=>l.ey===kids[0].r.t+5).map(l=>l.sx); desc+=` drops=${drops.length} arcs=${arcs.length}`; const single=kids.length===1?` SINGLE-CHILD lines=${JSON.stringify(lines)}`:""; desc+=single; }
    else desc+=` NO-KIDS lines=${JSON.stringify(lines)}`;
    out.push(desc);
  }
  // pruned, ghosts, sizefactor, multiple parent families
  const gh=cards.filter(c=>c.gh!=null), pf=cards.filter(c=>c.pf>1), sf=cards.filter(c=>c.r.f!=null), addme=cards.filter(c=>c.addme!=null);
  out.push(`ghosts=${gh.length} ${gh.map(c=>c.id+":"+c.n.slice(0,20)).join("; ")} | pf>1: ${pf.map(c=>c.n.slice(0,20)+"(pf="+c.pf+")").join("; ")} | sizeFactor: ${sf.map(c=>c.r.f).join(",")} | addme=${addme.length}`);
  console.log(out.join("\n"));
}
