"""Persistent, isolated experiment records and reporting for ECHO."""
import csv
import io
import json
import math
import uuid
import echo_memory
import echo_tasks

PROMPT_VERSION = "echo-v1"
ACTIVE = ("running", "stopping")


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS experiments (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, hypothesis TEXT NOT NULL, objective TEXT NOT NULL,
      config_json TEXT NOT NULL, profiles_json TEXT NOT NULL, model TEXT NOT NULL, prompt_version TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL, started_at TEXT, ended_at TEXT, updated_at TEXT NOT NULL, reason TEXT);
    CREATE TABLE IF NOT EXISTS experiment_steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, round INTEGER NOT NULL, agent_id TEXT NOT NULL,
      action_json TEXT NOT NULL, result TEXT NOT NULL, latency_ms REAL NOT NULL, input_tokens INTEGER NOT NULL,
      output_tokens INTEGER NOT NULL, usage_source TEXT NOT NULL, actual_model TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS experiment_steps_run ON experiment_steps(run_id,id);
    CREATE TABLE IF NOT EXISTS experiment_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
      assignee_id TEXT NOT NULL, status TEXT NOT NULL, report TEXT, fingerprint TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS experiment_tasks_run ON experiment_tasks(run_id,id);
    """)


def create(c, name, hypothesis, objective, config, profiles, model, timestamp):
    rid = str(uuid.uuid4())
    c.execute("""INSERT INTO experiments(id,name,hypothesis,objective,config_json,profiles_json,model,prompt_version,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,'draft',?,?)""", (rid, name, hypothesis, objective, json.dumps(config), json.dumps(profiles), model, PROMPT_VERSION, timestamp, timestamp))
    return rid


def unpack(row):
    data = dict(row)
    data["config"] = json.loads(data.pop("config_json"))
    data["profiles"] = json.loads(data.pop("profiles_json"))
    return data


def get(c, rid):
    row = c.execute("SELECT * FROM experiments WHERE id=?", (rid,)).fetchone()
    return unpack(row) if row else None


def active(c):
    return c.execute("SELECT id FROM experiments WHERE status IN ('running','stopping') LIMIT 1").fetchone() is not None


def status(c, rid, state, timestamp, reason=None):
    if state == "running":
        c.execute("UPDATE experiments SET status=?,started_at=?,updated_at=?,reason=NULL WHERE id=?", (state, timestamp, timestamp, rid))
    elif state == "stopping":
        c.execute("UPDATE experiments SET status=?,updated_at=? WHERE id=?", (state, timestamp, rid))
    else:
        c.execute("UPDATE experiments SET status=?,ended_at=?,updated_at=?,reason=? WHERE id=?", (state, timestamp, timestamp, reason, rid))


def interrupt(c, timestamp):
    c.execute("""UPDATE experiments SET status='interrupted',ended_at=?,updated_at=?,reason='Server stopped before the run finished.'
        WHERE status IN ('running','stopping')""", (timestamp, timestamp))


def step(c, rid, round_no, agent_id, action, result, latency, incoming, outgoing, source, model, timestamp):
    c.execute("""INSERT INTO experiment_steps(run_id,round,agent_id,action_json,result,latency_ms,input_tokens,output_tokens,usage_source,actual_model,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)""", (rid, round_no, agent_id, json.dumps(action), result, latency, incoming, outgoing, source, model, timestamp))
    c.execute("UPDATE experiments SET updated_at=? WHERE id=?", (timestamp, rid))


def steps(c, rid):
    result = []
    for row in c.execute("SELECT * FROM experiment_steps WHERE run_id=? ORDER BY id", (rid,)):
        item = dict(row)
        item["action"] = json.loads(item.pop("action_json"))
        result.append(item)
    return result


def tasks(c, rid):
    return [dict(row) for row in c.execute("SELECT * FROM experiment_tasks WHERE run_id=? ORDER BY id", (rid,))]


def metrics(records, task_records):
    total_latency = sum(r["latency_ms"] for r in records)
    return {"turns": len(records), "actions": sum(r["action"].get("type") != "idle" for r in records),
            "messages": sum(r["action"].get("type") == "message" for r in records),
            "tasks": len(task_records), "completed_tasks": sum(t["status"] == "completed" for t in task_records),
            "failed_tasks": sum(t["status"] == "failed" for t in task_records),
            "latency_ms": round(total_latency, 2), "mean_latency_ms": round(total_latency / len(records), 2) if records else 0,
            "input_tokens": sum(r["input_tokens"] for r in records), "output_tokens": sum(r["output_tokens"] for r in records),
            "estimated_usage_turns": sum(r["usage_source"] == "estimated" for r in records),
            "fallback_turns": sum(r["actual_model"] == "local-demo-fallback" for r in records)}


def report(c, rid):
    run = get(c, rid)
    if not run:
        return None
    records, task_records = steps(c, rid), tasks(c, rid)
    measured = metrics(records, task_records)
    cfg = run["config"]
    priced = run["model"] == "local-demo" or (cfg["input_usd_per_million"] > 0 and cfg["output_usd_per_million"] > 0)
    measured["estimated_cost_usd"] = ((measured["input_tokens"]*cfg["input_usd_per_million"] + measured["output_tokens"]*cfg["output_usd_per_million"])/1000000) if priced else None
    return {"run": run, "metrics": measured, "steps": records,
            "messages": [r for r in records if r["action"].get("type") == "message"], "tasks": task_records}


def context_for(c, run, agent_id):
    shared = run["config"]["mode"] == "collaborative"
    records = steps(c, run["id"])
    visible = [r for r in records if r["agent_id"] == agent_id or (shared and
               (r["action"].get("type") != "message" or not r["action"].get("recipient_id") or r["action"].get("recipient_id") == agent_id))]
    return "\n".join(f"{r['agent_id']} round {r['round']}: {json.dumps(r['action'], ensure_ascii=False)}" for r in visible[-12:])


def next_task(c, rid, agent_id):
    row = c.execute("""SELECT * FROM experiment_tasks WHERE run_id=? AND assignee_id=? AND status IN ('ready','in_progress')
        ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END,id LIMIT 1""", (rid, agent_id)).fetchone()
    return dict(row) if row else None


def apply(c, rid, agent_id, action, agent_ids, shared, secret=""):
    """Apply only to this run's simulated records. Return a readable outcome."""
    kind = action.get("type")
    if kind == "propose_task":
        title = echo_memory.clean(action.get("title"), secret)[:120].strip()
        desc = echo_memory.clean(action.get("description"), secret)[:1000].strip()
        key = echo_tasks.fingerprint(title)
        if not key or not desc or action.get("dependencies"):
            return "Proposal rejected."
        if c.execute("SELECT id FROM experiment_tasks WHERE run_id=? AND fingerprint=?", (rid, key)).fetchone():
            return "Duplicate proposal rejected."
        suggested = action.get("assignee_id")
        assignee = suggested if shared and isinstance(suggested, str) and suggested in agent_ids else agent_id
        c.execute("INSERT INTO experiment_tasks(run_id,title,description,assignee_id,status,fingerprint) VALUES(?,?,?,?,'ready',?)",
                  (rid, title, desc, assignee, key))
        return "Simulated task proposed and assigned."
    if kind in ("claim_task", "complete_task", "fail_task"):
        tid = action.get("task_id")
        row = c.execute("SELECT * FROM experiment_tasks WHERE run_id=? AND id=? AND assignee_id=?", (rid, tid if type(tid) is int else -1, agent_id)).fetchone()
        report = echo_memory.clean(action.get("report"), secret)[:2000].strip()
        if row and kind == "claim_task" and row["status"] == "ready":
            state = "in_progress"
        elif row and kind in ("complete_task", "fail_task") and row["status"] == "in_progress" and report:
            state = "completed" if kind == "complete_task" else "failed"
        else:
            return "Task transition rejected."
        c.execute("UPDATE experiment_tasks SET status=?,report=? WHERE id=?", (state, report or None, tid))
        return f"Simulated task {state}."
    return "Idle." if kind == "idle" else "Action recorded in the isolated run."


def normalize(action, valid_types, secret=""):
    kind = action.get("type")
    if kind not in valid_types:
        return {"type": "idle"}
    result = {"type": kind}
    for key in ("title", "description", "content", "report", "target", "recipient_id", "assignee_id"):
        value = action.get(key)
        if isinstance(value, str):
            result[key] = echo_memory.clean(value, secret)[:2000]
    for key in ("task_id", "reply_to_id"):
        if type(action.get(key)) is int:
            result[key] = action[key]
    for key in ("x", "y"):
        value = action.get(key)
        if type(value) in (int, float) and math.isfinite(value):
            result[key] = max(0, min(100, value))
    if action.get("dependencies"):
        result["dependencies"] = "unsupported"
    return result


def csv_report(data):
    out = io.StringIO(newline="")
    fields = ["record_type", "run_id", "name", "hypothesis", "objective", "mode", "model", "prompt_version", "config_json", "status",
              "round", "agent_id", "action", "content", "task_id", "task_title", "task_status", "report", "latency_ms", "input_tokens", "output_tokens", "usage_source", "actual_model", "created_at", "metrics_json"]
    writer = csv.DictWriter(out, fieldnames=fields)
    writer.writeheader()
    run = data["run"]
    base = {"run_id": run["id"], "name": run["name"], "hypothesis": run["hypothesis"], "objective": run["objective"],
            "mode": run["config"]["mode"], "model": run["model"], "prompt_version": run["prompt_version"],
            "config_json": json.dumps(run["config"]), "status": run["status"]}
    writer.writerow({**base, "record_type": "summary", "metrics_json": json.dumps(data["metrics"])})
    for step_row in data["steps"]:
        action = step_row["action"]
        writer.writerow({**base, "record_type": "step", **{k: step_row[k] for k in ("round", "agent_id", "latency_ms", "input_tokens", "output_tokens", "usage_source", "actual_model", "created_at")},
                         "action": action.get("type"), "content": json.dumps(action, ensure_ascii=False)})
    for task in data["tasks"]:
        writer.writerow({**base, "record_type": "task", "task_id": task["id"], "task_title": task["title"], "task_status": task["status"], "report": task["report"]})
    return out.getvalue()
