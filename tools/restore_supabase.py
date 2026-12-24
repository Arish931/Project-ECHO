"""Restore a Supabase mirror into a new local database. Never overwrites an existing file."""
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
from echo_supabase import SupabaseMirror

mirror = SupabaseMirror()
if not mirror.enabled:
    raise SystemExit("Configure the Supabase connection and enable ECHO_SUPABASE_SYNC first.")
target = Path(os.environ.get("ECHO_RESTORE_PATH", "echo-restored.db"))
if target.exists():
    raise SystemExit("Restore destination already exists. Choose a new ECHO_RESTORE_PATH.")
records = list(mirror.fetch_all())
if not records:
    raise SystemExit("The Supabase mirror is empty.")
app.DB_PATH = str(target)
app.init_db()
with sqlite3.connect(target) as conn:
    for record in records:
        table = record["collection"]
        if table not in {"agents", "settings", "messages", "notes", "projects", "tasks", "events", "world_state", "memories"}:
            continue
        data = record["data"]
        allowed = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
        if table == "world_state" and not allowed:
            conn.execute("CREATE TABLE world_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
            allowed = {"id", "payload"}
        cols = [key for key in data if key in allowed]
        if cols:
            marks = ",".join("?" for _ in cols)
            conn.execute(f"INSERT OR REPLACE INTO {table} ({','.join(cols)}) VALUES ({marks})", [data[key] for key in cols])
    conn.execute("UPDATE settings SET value='false' WHERE key='running'")
print(f"Restored {len(records)} records into {target}.")
