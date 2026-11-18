"""Public-domain/open-access archival PDF downloader and page text extractor.
Never fabricates personal records. Each page gets a status; originals preserved.
"""
import hashlib, io, json, re, urllib.request, urllib.parse, zipfile
from pathlib import Path
from pypdf import PdfReader
ROOT=Path(__file__).resolve().parent
OUT=ROOT/"processed"
OUT.mkdir(exist_ok=True)
LIMIT=100*1024*1024
def digest(data): return hashlib.sha256(data).hexdigest()
def clean(s): return re.sub(r"[^A-Za-z0-9_-]","_",s)[:70]
def main():
 sources=json.loads((ROOT/"sources.json").read_text(encoding="utf-8"))
 rows=[]
 for src in sources:
  row=dict(id=src["id"],url=src["url"],title=src["title"],archive_reference=src.get("archive_reference"),status="failed",pages=[])
  try:
   u=urllib.parse.urlparse(src["url"])
   if u.scheme!="https": raise ValueError("HTTPS required")
   req=urllib.request.Request(src["url"],headers={"User-Agent":"GAMLB-public-archive-research/1.0"})
   with urllib.request.urlopen(req,timeout=35) as r:
    if urllib.parse.urlparse(r.url).scheme!="https": raise ValueError("redirect not HTTPS")
    data=r.read(LIMIT+1)
   if len(data)>LIMIT: raise ValueError("document exceeds 100 MiB")
   if data.startswith(b"%PDF-"):
    ext="pdf"
    for i,page in enumerate(PdfReader(io.BytesIO(data)).pages,1):
     try:
      text=page.extract_text() or ""
      (OUT/f"{clean(src['id'])}_page_{i:04d}.txt").write_text(text,encoding="utf-8")
      row["pages"].append(dict(page=i,status="text_extracted" if text.strip() else "needs_manual_review_or_ocr",characters=len(text)))
     except Exception as e: row["pages"].append(dict(page=i,status="error",error=str(e)))
   elif data.startswith(b"\x89PNG"): ext="png";row["pages"]=[dict(page=1,status="needs_manual_review_or_ocr")]
   elif data.startswith(b"\xff\xd8\xff"): ext="jpg";row["pages"]=[dict(page=1,status="needs_manual_review_or_ocr")]
   elif data[:4] in (b"II*\x00",b"MM\x00*"): ext="tif";row["pages"]=[dict(page=1,status="needs_manual_review_or_ocr")]
   else: raise ValueError("unrecognized document format")
   name=f"{clean(src['id'])}.{ext}"
   (OUT/name).write_bytes(data)
   row.update(status="downloaded",original=name,bytes=len(data),sha256=digest(data))
  except Exception as e: row["error"]=str(e)
  rows.append(row)
 (OUT/"manifest.json").write_text(json.dumps(dict(sources=rows),ensure_ascii=False,indent=2),encoding="utf-8")
 files=sorted(p for p in OUT.iterdir() if p.is_file() and p.name!="manifest.json")
 groups=[]; group=[]; total=0
 for p in files:
  size=p.stat().st_size
  if size>LIMIT-1024*1024: raise ValueError(f"file too large: {p}")
  if group and total+size>LIMIT-1024*1024: groups.append(group);group=[];total=0
  group.append(p);total+=size
 if group or not groups: groups.append(group)
 for n,group in enumerate(groups,1):
  target=ROOT/f"GAMLB_GREEKS_{n:03d}.zip"
  with zipfile.ZipFile(target,"w",zipfile.ZIP_DEFLATED) as z:
   z.write(OUT/"manifest.json","manifest.json")
   for p in group: z.write(p,p.name)
  with zipfile.ZipFile(target) as z: assert z.testzip() is None
  assert target.stat().st_size<=LIMIT
  print(target,digest(target.read_bytes()))
 print("downloaded",sum(r["status"]=="downloaded" for r in rows),"failed",sum(r["status"]=="failed" for r in rows))
if __name__=="__main__": main()
