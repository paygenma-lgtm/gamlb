import hashlib, json, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent
DATA=ROOT/"data"
BACKUPS=ROOT/"backups"
BACKUPS.mkdir(exist_ok=True)
db=DATA/"greeks.sqlite"
manifest=DATA/"manifest.json"
dest=BACKUPS/"GAMLB_Greeks_1739_1959.zip"
with zipfile.ZipFile(dest,"w",compression=zipfile.ZIP_DEFLATED) as z:
 z.write(db,db.name)
 z.write(manifest,manifest.name)
with zipfile.ZipFile(dest) as z:
 assert z.testzip() is None
 assert hashlib.sha256(z.read(db.name)).hexdigest()==json.loads(z.read(manifest.name))["database_sha256"]
assert dest.stat().st_size <= 100*1024*1024, "Backup exceeds 100 MiB: splitting required"
print(f"Backup: {dest.stat().st_size} bytes")
