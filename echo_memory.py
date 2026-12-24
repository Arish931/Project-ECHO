"""Persistent individual and shared memories for ECHO."""
import json
import re

STOP_WORDS = set("a an and are as at be by can for from how i in is it of on or our that the their this to was we what when where which with you your".split())
KEY_PATTERN = re.compile(r"AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-]{30,}")


def clean(value, secret=""):
    text = str(value or "")
    if secret:
        text = text.replace(secret, "[redacted]")
    return KEY_PATTERN.sub("[redacted]", text)


def initialize(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id TEXT, title TEXT NOT NULL,
        content TEXT NOT NULL, source TEXT NOT NULL, source_id TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL,
        origin_key TEXT UNIQUE, deleted_at TEXT)""")
    conn.execute("CREATE INDEX IF NOT EXISTS memories_owner_time ON memories(owner_id, created_at DESC)")


def remember(conn, owner_id, title, content, source, created_at, tags=(), source_id=None, secret=""):
    title, content = clean(title, secret)[:120], clean(content, secret)[:4000]
    if not content.strip():
        return None
    tags = [clean(tag, secret).strip()[:40] for tag in tags[:12] if str(tag).strip()]
    ref = str(source_id) if source_id is not None else None
    origin = f"{source}:{ref}:{owner_id or 'shared'}" if ref is not None else None
    cursor = conn.execute("""INSERT OR IGNORE INTO memories
        (owner_id,title,content,source,source_id,tags_json,created_at,origin_key)
        VALUES(?,?,?,?,?,?,?,?)""", (owner_id, title or "Memory", content, source, ref, json.dumps(tags), created_at, origin))
    return cursor.lastrowid if cursor.rowcount else None


def unpack(row):
    item = dict(row)
    item["tags"] = json.loads(item.pop("tags_json") or "[]")
    item["scope"] = "agent" if item["owner_id"] else "shared"
    item.pop("origin_key", None)
    return item


def tokens(text):
    return {word for word in re.findall(r"[\w]+", text.lower()) if len(word) > 2 and word not in STOP_WORDS}


def retrieve(conn, agent_id, query="", limit=6, budget=1800, exclude=None):
    """Rank the agent's own and shared memories by keyword overlap, then recency."""
    query_tokens = set(sorted(tokens(query), key=lambda word: (-len(word), word))[:24])
    terms, args = [], [agent_id]
    for word in sorted(query_tokens):
        terms.append("(CASE WHEN instr(lower(title || ' ' || tags_json),?)>0 THEN 3 ELSE 0 END + CASE WHEN instr(lower(content),?)>0 THEN 1 ELSE 0 END)")
        args.extend((word, word))
    score = " + ".join(terms) or "0"
    rows = conn.execute(f"""SELECT *,({score}) AS relevance FROM memories WHERE deleted_at IS NULL
        AND (owner_id=? OR owner_id IS NULL) ORDER BY relevance DESC,created_at DESC,id DESC LIMIT 100""",
        (*args[1:], args[0])).fetchall()
    ranked = []
    for index, row in enumerate(rows):
        item = unpack(row)
        if exclude and (item["source"], item["source_id"]) == (exclude[0], str(exclude[1])):
            continue
        heading = tokens(item["title"] + " " + " ".join(item["tags"]))
        body = tokens(item["content"])
        score = 3 * len(query_tokens & heading) + len(query_tokens & body)
        ranked.append((score, -index, item))
    ranked.sort(key=lambda entry: (entry[0], entry[1]), reverse=True)
    result = []
    for _, _, item in ranked[:limit]:
        if budget <= 0:
            break
        content = item["content"][:min(500, budget)]
        result.append({key: item[key] for key in ("id", "owner_id", "title", "source", "created_at", "tags")} | {"content": content})
        budget -= len(content) + len(item["title"])
    return result


def backfill(conn, secret=""):
    """Import existing useful records once, without duplicating world chatter."""
    for row in conn.execute("SELECT * FROM messages WHERE COALESCE(source,'agent') <> 'world'").fetchall():
        owner = row["agent_id"] if row["recipient_id"] and row["agent_id"] != "HUMAN" else None
        owners = {owner} if owner else set()
        if row["recipient_id"] and row["recipient_id"] != "HUMAN":
            owners.add(row["recipient_id"])
        if not owners:
            owners.add(None)
        for owner in owners:
            remember(conn, owner, f"Conversation with {row['agent_name']}", row["content"], "message", row["created_at"],
                     ("conversation",), row["id"], secret)
    for table, source, field in (("notes", "note", "content"), ("projects", "project", "description"), ("tasks", "task", "description")):
        for row in conn.execute(f"SELECT * FROM {table}").fetchall():
            owner = row["agent_id"] if source == "note" else None
            remember(conn, owner, row["title"], row[field] or row["title"], source, row["created_at"], (source,), row["id"], secret)
