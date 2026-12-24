"""Persistent, local world movement. Rendering never triggers model calls."""
import heapq
import json
import math
import random
from pathlib import Path

LAYOUT = json.loads((Path(__file__).parent / "frontend/src/world/map.json").read_text(encoding="utf-8"))
TILE = LAYOUT["tile"]
SITES = {site["id"]: site for site in LAYOUT["sites"]}
ROLES = {
    "A01": ("library", "Reading research"), "A02": ("office", "Planning work"),
    "A03": ("studio", "Designing software"), "A04": ("lab", "Running experiments"),
    "A05": ("lab", "Reviewing results"), "A06": ("studio", "Sketching ideas"),
    "A07": ("park", "Exploring the park"), "A08": ("cafe", "Meeting colleagues"),
    "A09": ("library", "Reviewing evidence"), "A10": ("hall", "Coordinating work"),
}
ROLE_NAMES = {"researcher": ROLES["A01"], "strategist": ROLES["A02"], "programmer": ROLES["A03"],
              "engineer": ROLES["A03"], "scientist": ROLES["A04"], "analyst": ROLES["A05"],
              "designer": ROLES["A06"], "explorer": ROLES["A07"], "communicator": ROLES["A08"],
              "critic": ROLES["A09"], "coordinator": ROLES["A10"], "director": ROLES["A10"]}
VISITS = {
    "home": "Resting at home", "library": "Reading a book", "lab": "Examining samples",
    "office": "Planning work", "cafe": "Having a coffee", "market": "Browsing the market",
    "park": "Walking in the park", "garden": "Tending the garden",
    "community": "Meeting colleagues", "workshop": "Working on a project",
}
QUESTIONS = {
    "A01": "Could you help check the evidence for our current work?",
    "A02": "Can we review the next steps together?", "A03": "Could you review the proposed design with me?",
    "A04": "Can you help evaluate this hypothesis?", "A05": "Could we compare our latest observations?",
    "A06": "Can we review the usability of the proposal?", "A07": "Would you like to discuss what we found?",
    "A08": "Can we share our latest updates?", "A09": "Could you help examine the assumptions?",
    "A10": "Can we coordinate our next steps?",
}
ANSWERS = {
    "A01": "I can review the available evidence.", "A02": "I can organize the next steps.",
    "A03": "I can examine the design details.", "A04": "I can suggest a way to test it.",
    "A05": "I can compare the observations.", "A06": "I can review the user experience.",
    "A07": "I can share what I observed.", "A08": "I can summarize the discussion.",
    "A09": "I can check the assumptions.", "A10": "I can connect this with the team plan.",
}

def contains(rect, x, y):
    return rect["x"] <= x < rect["x"] + rect["w"] and rect["y"] <= y < rect["y"] + rect["h"]

def walkable(x, y):
    if not (0 <= x < LAYOUT["width"] and 0 <= y < LAYOUT["height"]):
        return False
    for d in LAYOUT["decor"]:
        if d["kind"] in ("tree", "street_tree") and contains(d, x, y):
            return False
    for s in LAYOUT["sites"]:
        if not contains(s, x, y):
            continue
        rx, ry = x-s["x"], y-s["y"]
        if s["kind"] not in ("park", "garden"):
            door = abs(rx-s["w"]/2) <= 12
            if rx < 8 or rx >= s["w"]-8 or ry < 8 or (ry >= s["h"]-8 and not door):
                return False
        for f in s["fixtures"]:
            if contains(f, rx, ry):
                return False
    return True

def cell(point):
    return (int(point[0] // TILE), int(point[1] // TILE))

def center(c):
    return [c[0]*TILE+TILE/2, c[1]*TILE+TILE/2]

class Navigator:
    def __init__(self):
        self.open = {(x, y) for y in range(LAYOUT["height"]//TILE)
                     for x in range(LAYOUT["width"]//TILE) if walkable(*center((x, y)))}

    def nearest(self, point):
        c = cell(point)
        if c in self.open:
            return c
        return min(self.open, key=lambda p: abs(p[0]-c[0])+abs(p[1]-c[1]))

    def path(self, start, end):
        a, b = self.nearest(start), self.nearest(end)
        queue = [(0, a)]
        cost, prev = {a: 0}, {}
        while queue:
            _, p = heapq.heappop(queue)
            if p == b:
                result = []
                while p != a:
                    result.append(center(p))
                    p = prev[p]
                result.reverse()
                # Keep turns and the destination for compact movement updates.
                compact = []
                for point in result:
                    if len(compact) >= 2:
                        p1, p2 = compact[-2], compact[-1]
                        if (p1[0] == p2[0] == point[0]) or (p1[1] == p2[1] == point[1]):
                            compact[-1] = point
                            continue
                    compact.append(point)
                return compact
            for n in ((p[0]+1,p[1]), (p[0]-1,p[1]), (p[0],p[1]+1), (p[0],p[1]-1)):
                if n not in self.open:
                    continue
                new = cost[p]+1
                if new < cost.get(n, float("inf")):
                    cost[n], prev[n] = new, p
                    heapq.heappush(queue, (new+abs(n[0]-b[0])+abs(n[1]-b[1]), n))
        return []

def site_at(x, y):
    return next((s for s in LAYOUT["sites"] if contains(s, x, y)), None)

class World:
    def __init__(self, db, log, message):
        self.db, self.log, self.message = db, log, message
        self.nav = Navigator()
        with db() as c:
            c.execute("CREATE TABLE IF NOT EXISTS world_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
            row = c.execute("SELECT payload FROM world_state WHERE id=1").fetchone()
        saved = json.loads(row[0]) if row else {}
        self.elapsed = saved.get("elapsed", 0.0)
        self.speed = saved.get("speed", 1)
        self.agents = saved.get("agents", {})
        self.last_save = self.elapsed
        occupied = {}
        with db() as c:
            profiles = [(r[0], r[1]) for r in c.execute("SELECT id,role FROM agents ORDER BY id")]
        self.roles = {}
        for aid, role in profiles:
            self.set_role(aid, role)
        agent_ids = [aid for aid, _ in profiles]
        for index, aid in enumerate(agent_ids):
            site_id, activity = self.roles[aid]
            if aid in self.agents:
                continue
            site = SITES[site_id]
            offset = occupied.get(site_id, 0)
            occupied[site_id] = offset + 1
            pos = center(self.nav.nearest([site["spot"][0] - offset*24, site["spot"][1] + offset*8]))
            self.agents[aid] = dict(x=pos[0], y=pos[1], activity=activity, site=site_id,
                                    path=[], dwell=8+index*2, sequence=0, talk_until=0, partner=None)
        self.save()

    def set_role(self, aid, role):
        self.roles[aid] = ROLE_NAMES.get(role.strip().lower(), ("hall", "Working on the shared objective"))

    def save(self):
        payload = json.dumps(dict(elapsed=self.elapsed, speed=self.speed, agents=self.agents))
        with self.db() as c:
            c.execute("INSERT INTO world_state(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload", (payload,))
        self.last_save = self.elapsed

    def navigate(self, aid, destination, activity, site_id=None):
        a = self.agents.get(aid)
        if not a:
            return False
        path = self.nav.path([a["x"], a["y"]], destination)
        if not path:
            return False
        a.update(path=path, activity="Walking", task=None, destination_activity=activity, destination_site=site_id,
                 partner=None, talk_until=0)
        return True

    def navigate_percent(self, aid, x, y):
        return self.navigate(aid, [x*LAYOUT["width"]/100, y*LAYOUT["height"]/100], "Exploring")

    def record_action(self, aid, action):
        a = self.agents.get(aid)
        if not a or a["path"] or a.get("partner"):
            return
        kind = action.get("type")
        activity = {"message": "Sharing an update", "create_note": "Writing a note",
                    "create_project": "Proposing a project", "propose_task": "Planning a task",
                    "inspect": "Inspecting the workspace"}.get(kind)
        if activity:
            a["activity"] = activity
            a["task"] = str(action.get("title", ""))[:120] or None

    def choose_visit(self, aid, a):
        role_site, role_activity = self.roles.get(aid, ("hall", "Working on the shared objective"))
        options = [role_site, "cafe", "park", "library", "market", "hall", "maple", "garden", "workshop"]
        seq = a["sequence"] + 1
        target_id = options[(seq + sum(map(ord, aid))) % len(options)]
        if target_id == a.get("site"):
            target_id = role_site if role_site != target_id else "park"
        site = SITES[target_id]
        activity = role_activity if target_id == role_site else VISITS[site["kind"]]
        if site["kind"] == "home":
            activity = ["Preparing breakfast", "Sleeping", "Reading at home", "Cooking a meal"][seq % 4]
        a["sequence"] = seq
        destination = site["spot"]
        fixture_kind = {"Preparing breakfast": "kitchen", "Cooking a meal": "kitchen", "Sleeping": "bed"}.get(activity)
        if fixture_kind:
            f = next((f for f in site["fixtures"] if f["kind"] == fixture_kind), None)
            if f:
                fx, fy = site["x"]+f["x"], site["y"]+f["y"]
                candidates = [center(p) for p in self.nav.open
                              if contains(site, *center(p)) and fx-12 <= center(p)[0] <= fx+f["w"]+12
                              and fy-12 <= center(p)[1] <= fy+f["h"]+12]
                if candidates:
                    destination = min(candidates, key=lambda p: math.hypot(p[0]-a["x"], p[1]-a["y"]))
        if not self.navigate(aid, destination, activity, target_id):
            a["dwell"] = 8

    def tick(self, seconds):
        dt = min(seconds, 1.0) * self.speed
        self.elapsed += dt
        for aid, a in self.agents.items():
            if a.get("talk_until", 0) > self.elapsed:
                continue
            if a.get("partner"):
                a["partner"] = None
                a["activity"] = "Meeting colleagues"
            if a["path"]:
                distance = 19 * dt
                while a["path"] and distance > 0:
                    tx, ty = a["path"][0]
                    dx, dy = tx-a["x"], ty-a["y"]
                    length = math.hypot(dx, dy)
                    if length <= distance:
                        a["x"], a["y"] = tx, ty
                        distance -= length
                        a["path"].pop(0)
                    else:
                        a["x"] += dx/length*distance
                        a["y"] += dy/length*distance
                        distance = 0
                if not a["path"]:
                    a["activity"] = a.pop("destination_activity", "Exploring")
                    a["site"] = a.pop("destination_site", None)
                    a["task"] = None
                    a["dwell"] = 14 + random.Random(f"{aid}:{a['sequence']}").randint(0, 15)
                    self.log(aid, aid, "world", f"Arrived at {SITES[a['site']]['name'] if a['site'] in SITES else 'village paths'}.")
            else:
                a["dwell"] -= dt
                if a["dwell"] <= 0:
                    self.choose_visit(aid, a)
        # Nearby colleagues exchange a short, recorded world interaction.
        ids = list(self.agents)
        buckets = {}
        for aid in ids:
            a = self.agents[aid]
            key = (int(a["x"]//24), int(a["y"]//24))
            buckets.setdefault(key, []).append(aid)
        order = {aid: i for i, aid in enumerate(ids)}
        for aid in ids:
            a = self.agents[aid]
            if a["path"] or a.get("partner") or self.elapsed < a.get("cooldown", 0):
                continue
            bx, by = int(a["x"]//24), int(a["y"]//24)
            neighbors = (bid for dx in (-1,0,1) for dy in (-1,0,1) for bid in buckets.get((bx+dx, by+dy), []))
            for bid in neighbors:
                if order[bid] <= order[aid]:
                    continue
                b = self.agents[bid]
                if b["path"] or b.get("partner") or self.elapsed < b.get("cooldown", 0):
                    continue
                if math.hypot(a["x"]-b["x"], a["y"]-b["y"]) <= 24:
                    a.update(partner=bid, talk_until=self.elapsed+5, cooldown=self.elapsed+55)
                    b.update(partner=aid, talk_until=self.elapsed+5, cooldown=self.elapsed+55)
                    self.message(aid, aid, QUESTIONS.get(aid, "Could we review the latest work?"), bid, "world")
                    self.message(bid, bid, ANSWERS.get(bid, "I can review the details."), aid, "world")
                    break
        if self.elapsed-self.last_save >= 5:
            self.save()

    def public(self):
        agents = {}
        for aid, a in self.agents.items():
            site = site_at(a["x"], a["y"])
            agents[aid] = {**a, "location": site["name"] if site else "Village paths",
                           "activity": f"Talking with {a['partner']}" if a.get("partner") else a["activity"]}
        minutes = 8*60+30+int(self.elapsed*2)
        return dict(agents=agents, speed=self.speed, day=1+minutes//1440,
                    time=f"{(minutes//60)%24:02d}:{minutes%60:02d}")
