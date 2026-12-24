"""Optional Supabase persistence mirror for the local ECHO database."""
import json
import os
import urllib.request
from urllib.parse import urlencode

APPEND_ONLY = ("messages", "notes", "events")
MUTABLE = {"agents": "id", "settings": "key", "projects": "id", "tasks": "id", "world_state": "id", "memories": "id"}

class SupabaseMirror:
    def __init__(self):
        self.url = os.getenv("SUPABASE_URL", "").rstrip("/")
        self.key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
        self.enabled = os.getenv("ECHO_SUPABASE_SYNC", "false").lower() == "true" and bool(self.url and self.key)
        self.cursors = {table: 0 for table in APPEND_ONLY}

    def request(self, method, query="", payload=None):
        headers = {"apikey": self.key, "Authorization": f"Bearer {self.key}", "Content-Type": "application/json"}
        if method == "POST":
            headers["Prefer"] = "resolution=merge-duplicates,return=minimal"
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(f"{self.url}/rest/v1/echo_records{query}", data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=15) as response:
            body = response.read()
            return json.loads(body) if body else None

    def sync(self, db):
        if not self.enabled:
            return
        for table in (*APPEND_ONLY, *MUTABLE):
            with db() as c:
                if table in APPEND_ONLY:
                    records = c.execute(f"SELECT * FROM {table} WHERE id > ? ORDER BY id", (self.cursors[table],)).fetchall()
                    key = "id"
                else:
                    records = c.execute(f"SELECT * FROM {table}").fetchall()
                    key = MUTABLE[table]
            for start in range(0, len(records), 200):
                batch = records[start:start+200]
                payload = [{"collection": table, "record_id": str(row[key]), "data": dict(row)} for row in batch]
                self.request("POST", "?on_conflict=collection,record_id", payload)
                if table in APPEND_ONLY:
                    self.cursors[table] = batch[-1][key]

    def fetch_all(self):
        offset = 0
        while True:
            query = urlencode({"select": "collection,record_id,data", "order": "collection.asc,record_id.asc", "limit": 500, "offset": offset})
            batch = self.request("GET", "?"+query) or []
            yield from batch
            if len(batch) < 500:
                break
            offset += len(batch)
