"""Generate the shared map layout used by the world engine and renderer."""
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT, TILE = 960, 704, 8
roads = [
    dict(x=0, y=144, w=960, h=32), dict(x=0, y=320, w=960, h=56),
    dict(x=0, y=536, w=960, h=32), dict(x=0, y=680, w=960, h=24),
    dict(x=440, y=0, w=64, h=704),
]
specs = [
    ("maple", "Maple House", "home", 32, 24, 128, 112),
    ("willow", "Willow House", "home", 208, 24, 128, 112),
    ("lab", "Research Lab", "lab", 536, 24, 176, 112),
    ("birch", "Birch House", "home", 784, 24, 136, 112),
    ("library", "Library", "library", 32, 192, 176, 112),
    ("office", "Planning Office", "office", 248, 192, 144, 112),
    ("cafe", "Fern Café", "cafe", 536, 192, 152, 112),
    ("market", "Market", "market", 744, 192, 176, 112),
    ("park", "Willow Park", "park", 32, 392, 160, 128),
    ("cedar", "Cedar House", "home", 240, 392, 144, 128),
    ("garden", "Garden Court", "garden", 536, 392, 152, 128),
    ("studio", "Design Studio", "office", 744, 392, 176, 128),
    ("ash", "Ash House", "home", 32, 576, 128, 104),
    ("hall", "Town Hall", "community", 208, 576, 176, 104),
    ("workshop", "Workshop", "workshop", 536, 576, 160, 104),
    ("orchard", "Orchard", "garden", 744, 576, 176, 104),
]

def fixture(kind, x, y, w, h):
    return dict(kind=kind, x=x, y=y, w=w, h=h)

def fixtures(kind, w, h):
    f = fixture
    if kind == "home":
        return [f("bed", 8, 8, 24, 32), f("nightstand", 32, 8, 16, 16),
                f("books", 8, 40, 24, 16),
                f("kitchen", w-40, 8, 32, 16), f("table", w-40, 32, 24, 24),
                f("sofa", 8, h-40, 32, 16), f("plant", w-24, h-32, 16, 16)]
    if kind == "library":
        return [f("books", 8, 8, 32, 16), f("books", w-40, 8, 32, 16),
                f("books", 8, 32, 16, 32), f("books", w-24, 32, 16, 32),
                f("table", 32, 32, 32, 24), f("table", w-64, 32, 32, 24),
                f("sofa", 8, h-32, 32, 16), f("plant", w-24, h-32, 16, 16)]
    if kind in ("lab", "workshop"):
        return [f("labbench", 8, 8, 40, 16), f("labbench", w-48, 8, 40, 16),
                f("computer", 8, 32, 24, 24), f("computer", w-32, 32, 24, 24),
                f("labbench", 8, h-40, 32, 16), f("plant", w-24, h-32, 16, 16)]
    if kind == "office":
        return [f("computer", 8, 8, 32, 24), f("computer", w-40, 8, 32, 24),
                f("books", 8, 40, 16, 24), f("table", w-40, 40, 32, 24),
                f("sofa", 8, h-32, 32, 16), f("plant", w-24, h-32, 16, 16)]
    if kind == "cafe":
        return [f("kitchen", 8, 8, 40, 16), f("kitchen", w-40, 8, 32, 16),
                f("table", 8, 32, 24, 24), f("table", w-32, 32, 24, 24),
                f("table", 8, h-40, 24, 24), f("plant", w-24, h-32, 16, 16)]
    if kind == "market":
        return [f("stall", 8, 8, 32, 24), f("stall", w-40, 8, 32, 24),
                f("stall", 8, 40, 32, 24), f("stall", w-40, 40, 32, 24),
                f("plant", 8, h-24, 16, 16)]
    if kind == "community":
        return [f("sofa", 8, 8, 32, 16), f("sofa", w-40, 8, 32, 16),
                f("table", 8, 32, 32, 24), f("table", w-40, 32, 32, 24)]
    if kind in ("park", "garden"):
        return [f("pond" if kind == "park" else "flowerbed", 8, 8, 40, 32),
                f("flowerbed", w-48, 8, 40, 32), f("bench", 8, 48, 24, 16),
                f("bench", w-32, 48, 24, 16), f("tree", 8, h-40, 24, 32),
                f("tree", w-32, h-40, 24, 32)]
    return []

sites = []
for key, name, kind, x, y, w, h in specs:
    furnishings = fixtures(kind, w, h)
    if kind in ("home", "office", "lab", "library", "community"):
        furnishings.append(fixture("partition", (w//2//8)*8, 8, 8, 32))
    sites.append(dict(id=key, name=name, kind=kind, x=x, y=y, w=w, h=h,
                      door=[x+w//2, y+h], spot=[x+w//2+4, y+60],
                      fixtures=furnishings))

def overlaps(a, b, margin=0):
    return (a['x'] < b['x']+b['w']+margin and a['x']+a['w']+margin > b['x']
            and a['y'] < b['y']+b['h']+margin and a['y']+a['h']+margin > b['y'])

rng = random.Random(42)
decor = []
for y in range(8, HEIGHT-16, 24):
    for x in range(8, WIDTH-16, 24):
        box = dict(x=x, y=y, w=24, h=24)
        if any(overlaps(box, s, 8) for s in sites) or any(overlaps(box, r, 4) for r in roads):
            continue
        if rng.random() < .72:
            decor.append(dict(kind="tree", **box))
        else:
            decor.append(dict(kind="flowers", **box))
# Street trees occupy the narrow planted strips beside the roads.
for y in (136, 312, 384, 528, 568):
    for x in range(12, WIDTH-12, 28):
        box = dict(x=x, y=y, w=8, h=8)
        if any(overlaps(box, s) for s in sites) or any(overlaps(box, r) for r in roads):
            continue
        if any(abs(x+4-s["door"][0]) < 17 and s["y"] < y < s["y"]+s["h"]+20 for s in sites):
            continue
        decor.append(dict(kind="street_tree", **box))
layout = dict(width=WIDTH, height=HEIGHT, tile=TILE, roads=roads, sites=sites, decor=decor)
out = ROOT / "frontend" / "src" / "world" / "map.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(layout, indent=2), encoding="utf-8")
