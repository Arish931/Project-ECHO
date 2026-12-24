"""Task lifecycle and scheduling for the simulated workspace."""
import json
import re

ACTIVE = ("proposed", "ready", "in_progress")
TERMINAL = ("completed", "cancelled", "failed")
MAX_TASK_TURNS = 6


def fingerprint(title):
    return " ".join(re.findall(r"\w+", title.casefold()))


def initialize(conn):
    columns = {r[1] for r in conn.execute("PRAGMA table_info(tasks)")}
    additions = {"assignee_id": "TEXT", "dependencies_json": "TEXT NOT NULL DEFAULT '[]'",
                 "completion_report": "TEXT", "fingerprint": "TEXT", "updated_at": "TEXT",
                 "turns": "INTEGER NOT NULL DEFAULT 0"}
    for name, definition in additions.items():
        if name not in columns:
            conn.execute(f"ALTER TABLE tasks ADD COLUMN {name} {definition}")
    for row in conn.execute("SELECT id,title,created_at FROM tasks WHERE fingerprint IS NULL").fetchall():
        conn.execute("UPDATE tasks SET fingerprint=?,updated_at=COALESCE(updated_at,?) WHERE id=?",
                     (fingerprint(row["title"] or ""), row["created_at"], row["id"]))
    conn.execute("CREATE INDEX IF NOT EXISTS tasks_fingerprint ON tasks(fingerprint)")


def unpack(row):
    task = dict(row)
    task["dependencies"] = json.loads(task.pop("dependencies_json") or "[]")
    task.pop("fingerprint", None)
    return task


def create(conn, author, title, description, dependencies, assignee, timestamp, agent_ids):
    title, description = title.strip()[:120], description.strip()[:1000]
    key = fingerprint(title)
    if not key or not description:
        raise ValueError("A task needs a title and description.")
    if assignee is not None and (not isinstance(assignee, str) or assignee not in agent_ids):
        raise ValueError("Unknown assignee.")
    if not isinstance(dependencies, list) or len(dependencies) > 20 or any(type(d) is not int for d in dependencies):
        raise ValueError("Dependencies must be a list of up to 20 task IDs.")
    dependencies = list(dict.fromkeys(dependencies))
    conn.execute("BEGIN IMMEDIATE")
    duplicate = conn.execute("SELECT id FROM tasks WHERE fingerprint=? AND status <> 'cancelled' ORDER BY id LIMIT 1", (key,)).fetchone()
    if duplicate:
        raise ValueError(f"A task with this title already exists (#{duplicate['id']}).")
    for dep in dependencies:
        row = conn.execute("SELECT status FROM tasks WHERE id=?", (dep,)).fetchone()
        if not row or row["status"] in ("cancelled", "failed"):
            raise ValueError(f"Dependency #{dep} is unavailable.")
    cur = conn.execute("""INSERT INTO tasks(agent_id,title,description,status,created_at,updated_at,
        assignee_id,dependencies_json,fingerprint) VALUES(?,?,?,'proposed',?,?,?,?,?)""",
        (author, title, description, timestamp, timestamp, assignee, json.dumps(dependencies), key))
    return cur.lastrowid


def choose_agent(task, agents):
    words = set(fingerprint((task["title"] or "") + " " + (task["description"] or "")).split())
    ranked = []
    for agent in agents:
        role = set(fingerprint(agent["role"] + " " + " ".join(json.loads(agent.get("skills_json") or "[]"))).split())
        ranked.append((len(words & role), agent["id"] == task["agent_id"], agent["id"]))
    return max(ranked, key=lambda x: (x[0], x[1], -int(x[2][1:])))[2] if ranked else None


def schedule(conn, agents, timestamp):
    tasks = {r["id"]: unpack(r) for r in conn.execute("SELECT * FROM tasks ORDER BY id")}
    for task in tasks.values():
        if task["status"] != "proposed":
            continue
        earlier = any(t["id"] < task["id"] and t["status"] != "cancelled" and fingerprint(t["title"] or "") == fingerprint(task["title"] or "") for t in tasks.values())
        deps = [tasks.get(i) for i in task["dependencies"]]
        if earlier or any(not d or d["status"] in ("failed", "cancelled") for d in deps):
            reason = "Duplicate task." if earlier else "A dependency is unavailable."
            conn.execute("UPDATE tasks SET status='cancelled',completion_report=?,updated_at=? WHERE id=?", (reason, timestamp, task["id"]))
        elif all(d["status"] == "completed" for d in deps):
            valid = {a["id"] for a in agents}
            assignee = task["assignee_id"] if task["assignee_id"] in valid else choose_agent(task, agents)
            if assignee:
                conn.execute("UPDATE tasks SET status='ready',assignee_id=?,updated_at=? WHERE id=?", (assignee, timestamp, task["id"]))


def next_task(conn, agent_id):
    row = conn.execute("""SELECT * FROM tasks WHERE assignee_id=? AND status IN ('ready','in_progress')
        ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END,id LIMIT 1""", (agent_id,)).fetchone()
    return unpack(row) if row else None


def transition(conn, task_id, agent_id, action, report, timestamp):
    row = conn.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    if not row or row["assignee_id"] != agent_id:
        raise ValueError("Task is not assigned to this agent.")
    if action == "claim_task" and row["status"] == "ready":
        status = "in_progress"
    elif action in ("complete_task", "fail_task") and row["status"] == "in_progress" and report.strip():
        status = "completed" if action == "complete_task" else "failed"
    else:
        raise ValueError("Invalid task transition or missing report.")
    conn.execute("UPDATE tasks SET status=?,completion_report=?,updated_at=? WHERE id=?", (status, report.strip()[:2000] or None, timestamp, task_id))
    return status


def count_turn(conn, task_id, timestamp):
    conn.execute("UPDATE tasks SET turns=turns+1,updated_at=? WHERE id=?", (timestamp, task_id))
    row = conn.execute("SELECT turns FROM tasks WHERE id=?", (task_id,)).fetchone()
    if row and row["turns"] >= MAX_TASK_TURNS:
        conn.execute("""UPDATE tasks SET status='failed',completion_report='Stopped after the task turn limit.',updated_at=?
            WHERE id=? AND status IN ('ready','in_progress')""", (timestamp, task_id))
