"""Idempotent verified-record import. No speculative or generated people."""
import hashlib, json, sqlite3
from pathlib import Path
ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DATA.mkdir(exist_ok=True)
DB = DATA / "greeks.sqlite"
QUEUE = ROOT / "verified_records.jsonl"
con = sqlite3.connect(DB)
con.execute("PRAGMA foreign_keys=ON")
con.executescript("""
CREATE TABLE IF NOT EXISTS sources (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, archive_reference TEXT NOT NULL,
 url TEXT, verification_note TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS persons (
 id TEXT PRIMARY KEY, original_name TEXT NOT NULL, normalized_name TEXT,
 birth_year INTEGER, death_year INTEGER, place_of_origin TEXT,
 destination TEXT, source_id TEXT NOT NULL REFERENCES sources(id),
 citation_detail TEXT NOT NULL, confidence TEXT NOT NULL
 CHECK(confidence IN ('verified','probable')),
 notes TEXT);
CREATE TABLE IF NOT EXISTS family_links (
 person_id TEXT NOT NULL REFERENCES persons(id),
 relative_id TEXT NOT NULL REFERENCES persons(id),
 relation TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES sources(id),
 PRIMARY KEY(person_id,relative_id,relation,source_id));
""")
count = 0
with con:
 if QUEUE.exists():
  for lineno, line in enumerate(QUEUE.read_text(encoding="utf-8").splitlines(),1):
   if not line.strip(): continue
   rec=json.loads(line)
   if rec.get("type")=="source":
    for key in ("id","title","archive_reference","verification_note"):
     if not rec.get(key): raise ValueError(f"line {lineno}: missing {key}")
    con.execute("INSERT OR IGNORE INTO sources VALUES (?,?,?,?,?)",
      tuple(rec.get(k) for k in ("id","title","archive_reference","url","verification_note")))
   elif rec.get("type")=="person":
    for key in ("id","original_name","source_id","citation_detail","confidence"):
     if not rec.get(key): raise ValueError(f"line {lineno}: missing {key}")
    if rec["confidence"] not in ("verified","probable"): raise ValueError("invalid confidence")
    keys=("id","original_name","normalized_name","birth_year","death_year","place_of_origin","destination","source_id","citation_detail","confidence","notes")
    con.execute("INSERT OR IGNORE INTO persons VALUES ("+",".join("?" for _ in keys)+")",
       tuple(rec.get(k) for k in keys))
    count+=1
   else: raise ValueError(f"line {lineno}: unknown type")
con.close()
digest=hashlib.sha256(DB.read_bytes()).hexdigest()
with sqlite3.connect(DB) as c:
 n=c.execute("SELECT COUNT(*) FROM persons").fetchone()[0]
 s=c.execute("SELECT COUNT(*) FROM sources").fetchone()[0]
(DATA/"manifest.json").write_text(json.dumps({"period":"1739-1959","persons":n,"sources":s,"database_sha256":digest},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(f"Persons: {n}; sources: {s}; SHA256: {digest}")
