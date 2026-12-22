"""Bouwt data/wereld.json + data/wereld.bin uit de opgehaalde kaartdata.

Gebruik: python build_world.py BRONMAP [--grootte 1200]
Vereist: pip install shapely pyproj numpy pillow mapbox_earcut

Alles staat in meters in Rijksdriehoekscoordinaten (EPSG:28992) ten opzichte van
het midden: x = oost, z = zuid, y = omhoog. De viewer weet niets van de bronnen;
wie een betere bron toevoegt, hoeft alleen dit script aan te passen.
"""
import argparse, collections, json, math, os, random
import mapbox_earcut as earcut
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, split, substring, transform, unary_union
from shapely.strtree import STRtree

ap = argparse.ArgumentParser()
ap.add_argument("bron")
ap.add_argument("--lat", type=float, default=52.128)
ap.add_argument("--lon", type=float, default=5.578)
ap.add_argument("--grootte", type=int, default=1200, help="zijde van het gebied in meters")
ap.add_argument("--start", default="Valkappel", help="straat waar je begint")
A = ap.parse_args()
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
CHUNK, HALF = 200, A.grootte / 2
random.seed(3771)

to_rd = Transformer.from_crs(4326, 28992, always_xy=True)
CX, CY = (round(v) for v in to_rd.transform(A.lon, A.lat))
AREA = box(-HALF, -HALF, HALF, HALF)


def project(g):
    def f(x, y, z=None):
        e, n = to_rd.transform(x, y)
        return np.asarray(e) - CX, CY - np.asarray(n)
    return transform(f, g)


def load(name):
    out = []
    for f in json.load(open(os.path.join(A.bron, name + ".geojson")))["features"]:
        p = f["properties"]
        g = shape(f["geometry"])
        if g.bounds[2] - g.bounds[0] > 0.5:      # wereldwijde vlakken (zee, continent)
            continue
        g = project(g)
        if not g.is_valid:
            g = g.buffer(0)
        if g.intersects(AREA):
            out.append((g, p))
    return out


def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [q for p in getattr(g, "geoms", []) for q in polys(p)]


def lines(g):
    if g.is_empty: return []
    if g.geom_type == "LineString": return [g]
    return [q for p in getattr(g, "geoms", []) for q in lines(p)]


def triangulate(p):
    rings = [np.array(r.coords)[:-1, :2] for r in [p.exterior, *p.interiors]]
    v = np.vstack(rings)
    return v, earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32))


# ---------------------------------------------------------------- vlakken
WIDTH = dict(motorway=11, primary=7.5, secondary=7, tertiary=6.2, unclassified=4.6, residential=5,
             living_street=4.6, service=3.6, pedestrian=4, track=2.6, cycleway=2.8, footway=1.7, path=1.4)
ASPHALT = {"motorway", "primary", "secondary", "tertiary", "unclassified"}
CARS = ASPHALT | {"residential", "living_street", "service"}

surf = collections.defaultdict(list)
streets, bridges, center = [], [], []
road_lines = []
for g, p in load("segment"):
    c = p.get("class")
    if c not in WIDTH or p.get("subtype") != "road": continue
    flags = p.get("road_flags") or []
    if any("is_tunnel" in f.get("values", []) for f in flags): continue
    w = WIDTH[c]
    for ln in lines(g):
        kind = ("asfalt" if c in ASPHALT else "klinker" if c in CARS or c == "pedestrian"
                else "fietspad" if c == "cycleway" else "zandpad" if c in ("path", "track") else "stoep")
        surf[kind].append(ln.buffer(w / 2, cap_style="round", quad_segs=4))
        if c in ("residential", "living_street", "tertiary"):
            surf["stoep"].append(ln.buffer(w / 2 + 1.6, quad_segs=4))
        road_lines.append((ln, c))
        if c in ("secondary", "tertiary", "primary"): center.append((ln, w))
        name = (p.get("names") or {}).get("primary")
        if name: streets.append((name, c, ln))
        for f in flags:
            if "is_bridge" in f.get("values", []):
                a, b = f.get("between") or [0, 1]
                s = substring(ln, a, b, normalized=True)
                if s.length > 1: bridges.append((s, w))
print("bruggen", len(bridges), "straatstukken", len(streets))

for ln, w in center:                             # onderbroken middenstreep
    d = 2.0
    while d < ln.length - 2:
        surf["streep"].append(substring(ln, d, min(d + 2.2, ln.length)).buffer(0.06, cap_style="flat"))
        d += 5.5

LAND = {"grass": "gras", "farmland": "akker", "meadow": "gras", "playground": "speel", "pitch": "sport",
        "park": "gras", "cemetery": "gras", "allotments": "akker", "garden": "gras", "forest": "bos",
        "wood": "bos", "grassland": "gras", "scrub": "bos", "shrubbery": "bos"}
greens, tree_spots = [], []
for src in ("land_use", "land"):
    for g, p in load(src):
        k = LAND.get(p.get("class"))
        if p.get("class") == "tree" and g.geom_type == "Point": tree_spots.append((g.x, g.y))
        if p.get("class") == "residential": surf["wijk"] += polys(g)
        if k:
            surf[k] += polys(g)
            if p.get("class") in ("grass", "park", "grassland"): greens += polys(g)
wpoly, wline = [], []
for g, p in load("water"):
    tags = str(p.get("source_tags"))
    if "tunnel" in tags or p.get("level", 0) < 0: continue
    wpoly += polys(g)
    for ln in lines(g): wline.append((ln, {"river": 5, "stream": 2.4, "canal": 2.4}.get(p.get("subtype"), 1.4)))
wu = unary_union(wpoly)
surf["water"] = [wu] + [ln.buffer(w / 2, cap_style="flat") for ln, w in wline if ln.intersection(wu).length < ln.length * .5]
surf["oever"] = [g.buffer(1.3) for g in surf["water"]]

# volgorde = tekenvolgorde (later ligt boven eerder)
ORDER = ["wijk", "akker", "gras", "bos", "sport", "speel", "oever", "water", "zandpad", "stoep",
         "klinker", "fietspad", "asfalt", "streep"]
merged = {k: unary_union(surf[k]).intersection(AREA).simplify(0.04) for k in ORDER if surf[k]}

# ---------------------------------------------------------------- gebouwen
T_HOUSE, T_SHED, T_FLAT, T_HALL = 0, 1, 2, 3
blds = []
for g, p in load("building"):
    if p.get("is_underground"): continue
    for q in polys(g.simplify(0.05)):
        if q.area < 4 or not AREA.contains(q.centroid): continue
        c, a = p.get("class"), q.area
        if c in ("industrial", "commercial", "retail", "sports_centre"): t, eave = T_HALL, 6.5
        elif c == "apartments": t, eave = T_FLAT, 11.4
        elif c in ("school", "public", "office"): t, eave = T_FLAT, 5.8
        elif a < 38 or c in ("shed", "garage", "roof"): t, eave = T_SHED, 2.6
        elif a > 320: t, eave = (T_FLAT, 8.7) if c == "house" else (T_HALL, 6)
        else: t, eave = T_HOUSE, 5.5
        if p.get("height"): eave = p["height"] * (.65 if t == T_HOUSE else 1)
        blds.append(dict(g=q.buffer(0), t=t, eave=eave, id=p["id"]))
blds = [b for b in blds if b["g"].geom_type == "Polygon"]
tree = STRtree([b["g"] for b in blds])
rtree = STRtree([l for l, _ in road_lines])


def rect_axes(g):
    r = np.array(g.minimum_rotated_rectangle.exterior.coords)[:3]
    e1, e2 = r[1] - r[0], r[2] - r[1]
    l1, l2 = np.hypot(*e1), np.hypot(*e2)
    return ((e1 / l1, l1), (e2 / l2, l2)) if l1 >= l2 else ((e2 / l2, l2), (e1 / l1, l1))


class Mesh:
    """Losse vlakken; per hoekpunt: positie (cm), muurmaat (cm) en eigenschappen."""
    def __init__(s): s.v, s.m, s.i = [], [], []

    def add(s, pts, tris, meta):
        n = len(s.v)
        s.v += pts; s.m += meta; s.i += [n + int(t) for t in tris]


def wall(m, a, b, ha, hb, flag, t, seed, eave):
    L = math.dist(a, b)
    if L < .05: return
    k = lambda u, v: (u, v, L, eave, flag, t, seed, 0)
    m.add([(a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], hb, b[1]), (a[0], ha, a[1])], [0, 1, 2, 0, 2, 3],
          [k(0, 0), k(L, 0), k(L, hb), k(0, ha)])


walls, roofs = collections.defaultdict(Mesh), collections.defaultdict(Mesh)
key = lambda x, z: (min(int((x + HALF) // CHUNK), int(A.grootte // CHUNK) - 1), min(int((z + HALF) // CHUNK), int(A.grootte // CHUNK) - 1))
for n, b in enumerate(blds):
    g = b["g"]; g = Polygon(g.exterior.coords[::-1], [i.coords for i in g.interiors]) if g.exterior.is_ccw else g
    c = np.array(g.centroid.coords[0]); ch = key(*c)
    near = [j for j in tree.query(g.buffer(.4)) if j != n and blds[j]["t"] == T_HOUSE and blds[j]["g"].distance(g) < .3]
    (ax, l1), (ay, l2) = rect_axes(g)
    rid, half = ax, l2 / 2
    if near:                                     # rijtjeshuis: nok loopt door naar de buren
        s1 = max(abs((np.array(blds[j]["g"].centroid.coords[0]) - c) @ ax) for j in near)
        s2 = max(abs((np.array(blds[j]["g"].centroid.coords[0]) - c) @ ay) for j in near)
        if s2 > s1: rid, half = ay, l1 / 2
    # rijtjes delen kleur: zaad op basis van grove ligging van de rij
    seed = (hash((round(float(c @ np.array([rid[1], -rid[0]])) / 6), round(float(math.atan2(rid[1], rid[0]) % math.pi) * 6))) if near else n * 37) % 251
    gable = b["t"] == T_HOUSE and half < 9
    mc = np.array(g.minimum_rotated_rectangle.centroid.coords[0])
    nrm = np.array([-rid[1], rid[0]])
    rise = min(half * .95, 4.6) if gable else 0
    H = lambda p: b["eave"] + rise * max(0, 1 - abs((np.array(p[:2]) - mc) @ nrm) / half)
    b["h"] = b["eave"] + rise
    ring = list(g.exterior.coords)
    edges = list(zip(ring[:-1], ring[1:]))
    front, best = None, 1e9
    if b["t"] == T_HOUSE:
        for k_, (p, q) in enumerate(edges):
            L = math.dist(p, q)
            if L < 2.6: continue
            dirn = (np.array(q) - p) / L
            if near and abs(dirn @ rid) < .8: continue
            mid = Point((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            r = road_lines[rtree.nearest(mid)][0].distance(mid) - L * .15
            if r < best: front, best = k_, r
    for k_, (p, q) in enumerate(edges):
        L = math.dist(p, q)
        if L < .05: continue
        dirn = (np.array(q) - p) / L
        flag = 2 if k_ == front else 0 if b["t"] == T_SHED or L < 1.8 else 1
        if b["t"] == T_HOUSE and flag == 1 and abs(dirn @ rid) < .8: flag = 0
        dp, dq = (np.array(p) - mc) @ nrm, (np.array(q) - mc) @ nrm
        if gable and dp * dq < 0 and min(abs(dp), abs(dq)) > .05:
            t_ = dp / (dp - dq); mdl = (p[0] + (q[0] - p[0]) * t_, p[1] + (q[1] - p[1]) * t_)
            wall(walls[ch], p, mdl, H(p), H(mdl), 0, b["t"], seed, b["eave"])
            wall(walls[ch], mdl, q, H(mdl), H(q), 0, b["t"], seed, b["eave"])
        else:
            wall(walls[ch], p, q, H(p), H(q), flag, b["t"], seed, b["eave"])
    for hole in g.interiors:
        hc = list(hole.coords)
        if Polygon(hc).exterior.is_ccw is False: hc = hc[::-1]
        for p, q in zip(hc[:-1], hc[1:]): wall(walls[ch], p, q, b["eave"], b["eave"], 0, b["t"], seed, b["eave"])
    parts = [g]
    if gable:
        far = rid * 100
        parts = polys(split(g, LineString([mc - far, mc + far])))
    for part in parts:
        v, tr = triangulate(part)
        t3 = tr.reshape(-1, 3)
        a_, b_, c_ = v[t3[:, 0]], v[t3[:, 1]], v[t3[:, 2]]
        flip = ((b_ - a_)[:, 0] * (c_ - a_)[:, 1] - (b_ - a_)[:, 1] * (c_ - a_)[:, 0]) > 0
        t3 = np.where(flip[:, None], t3[:, ::-1], t3)
        roofs[ch].add([(p[0], H(p), p[1]) for p in v], t3.ravel(),
                      [((p - mc) @ rid, abs((p - mc) @ nrm), 0, b["eave"], int(gable), b["t"], seed, 0) for p in v])
print("gebouwen", len(blds), collections.Counter(b["t"] for b in blds))

# ---------------------------------------------------------------- bomen, heggen
btree = STRtree([b["g"] for b in blds])
paved = unary_union([merged[k] for k in ("asfalt", "klinker", "fietspad", "stoep", "water") if k in merged])
from shapely.prepared import prep
pv = prep(paved.buffer(.6))
free = lambda x, z, d: not pv.contains(Point(x, z)) and AREA.contains(Point(x, z)) and not len(btree.query(Point(x, z), "dwithin", d))
trees = [(x, z, random.uniform(7, 11), 0) for x, z in tree_spots if AREA.contains(Point(x, z))]


def scatter(p, dens, hmin, hmax, kind, d):
    x0, z0, x1, z1 = p.bounds; pp = prep(p)
    for _ in range(int((x1 - x0) * (z1 - z0) * dens)):
        x, z = random.uniform(x0, x1), random.uniform(z0, z1)
        if pp.contains(Point(x, z)) and free(x, z, d): trees.append((x, z, random.uniform(hmin, hmax), kind))


for p in polys(merged.get("bos", Polygon())): scatter(p, 1 / 38, 7, 15, 0, 3)
for p in polys(unary_union(greens).intersection(AREA)): scatter(p, 1 / 240, 5, 10, 0, 3.5)
for b in blds:                                   # tuinen: struiken en kleine bomen
    if b["t"] != T_HOUSE: continue
    for _ in range(2):
        a, r = random.uniform(0, 6.28), random.uniform(6, 13); c = b["g"].centroid
        x, z = c.x + math.cos(a) * r, c.y + math.sin(a) * r
        if free(x, z, .9): trees.append((x, z, random.uniform(1.2, 4.2), 1))
hedges = [ln for g, p in load("infrastructure") if p.get("class") == "hedge" for ln in lines(g.intersection(AREA)) or [LineString(q.exterior.coords) for q in polys(g)]]
print("bomen", len(trees), "heggen", len(hedges))

# ---------------------------------------------------------------- raster voor botsing, ondergrond en minikaart
RES = .5; N = int(A.grootte / RES)
im = Image.new("L", (N, N), 0); dr = ImageDraw.Draw(im)
def paint(g, val):
    for p in polys(g):
        # gaten: apart masker, zodat ze niet over eerdere lagen heen schrijven
        px = lambda r: [((x + HALF) / RES, (z + HALF) / RES) for x, z in r.coords]
        if not p.interiors: dr.polygon(px(p.exterior), fill=val); continue
        x0, z0, x1, z1 = [int((v + HALF) / RES) for v in p.bounds]
        m = Image.new("1", (x1 - x0 + 2, z1 - z0 + 2)); md = ImageDraw.Draw(m)
        off = lambda r: [(a - x0, b_ - z0) for a, b_ in px(r)]
        md.polygon(off(p.exterior), fill=1)
        for i in p.interiors: md.polygon(off(i), fill=0)
        im.paste(val, (x0, z0), m)
CODE = dict(akker=1, gras=1, bos=2, sport=1, speel=1, water=3, zandpad=4, stoep=5, klinker=6, fietspad=7, asfalt=8)
for k in ORDER:
    if k in CODE and k in merged: paint(merged[k], CODE[k])
for b in blds: paint(b["g"], 9)
ras = np.asarray(im).ravel()
cut = np.flatnonzero(np.diff(ras)) + 1
starts = np.concatenate([[0], cut]); lens = np.diff(np.concatenate([starts, [len(ras)]]))
rle = []
for s, l in zip(starts, lens):
    while l > 0: rle += [int(ras[s]), min(int(l), 65535)]; l -= 65535

# ---------------------------------------------------------------- wegschrijven
blob = bytearray()
def put(arr, dt):
    while len(blob) % 4: blob.append(0)
    a = np.asarray(arr, dtype=np.float64); a = np.round(a).astype(dt)
    o = len(blob); blob.extend(a.tobytes()); return [o, int(a.size)]

def put_mesh(m, ox, oz):
    v = (np.array(m.v) - [ox, 0, oz]) * 100
    a = np.array(m.m, dtype=float)
    return dict(p=put(np.clip(v, -32767, 32767).ravel(), "<i2"), m=put(np.clip(a[:, :4] * 100, -32767, 32767).ravel(), "<i2"),
                k=put(a[:, 4:].ravel(), "u1"), i=put(m.i, "<u4"))

chunks = []
nc = int(A.grootte // CHUNK)
for cx in range(nc):
    for cz in range(nc):
        x0, z0 = -HALF + cx * CHUNK, -HALF + cz * CHUNK
        ox, oz = x0 + CHUNK / 2, z0 + CHUNK / 2
        cell, c = box(x0, z0, x0 + CHUNK, z0 + CHUNK), dict(x=ox, z=oz, vlak={})
        for k, g in merged.items():
            V, I = [], []
            for p in polys(g.intersection(cell)):
                if p.area < .02: continue
                v, t = triangulate(p); n = len(V); V += v.tolist(); I += [n + int(i) for i in t]
            if I: c["vlak"][k] = dict(p=put(((np.array(V) - [ox, oz]) * 100).ravel(), "<i2"), i=put(I, "<u4"))
        if (cx, cz) in walls:
            c["muur"] = put_mesh(walls[cx, cz], ox, oz); c["dak"] = put_mesh(roofs[cx, cz], ox, oz)
        chunks.append(c)

r1 = lambda ln: [[round(x, 1), round(z, 1)] for x, z, *_ in ln.simplify(.3).coords]
names = collections.defaultdict(list)
for name, c, ln in streets:
    for l in lines(ln.intersection(AREA)): names[name].append(r1(l))
st = max((l for n_, c, l in streets if n_ == A.start), key=lambda l: l.length, default=road_lines[0][0])
p0, p1 = st.interpolate(st.length * .3), st.interpolate(st.length * .3 + 2)
world = dict(versie=1, bron="Kaart: © OpenStreetMap-bijdragers, Overture Maps, Microsoft", grootte=A.grootte, blok=CHUNK, rd=[CX, CY], raster=dict(n=N, res=RES, rle=put(rle, "<u2")),
             lagen=[k for k in ORDER if k in merged], blokken=chunks, straten=names,
             bomen=put(np.array([[x * 10, z * 10, h * 10, k] for x, z, h, k in trees]).ravel(), "<i2"),
             heggen=[r1(h) for h in hedges], bruggen=[dict(l=r1(s), b=w) for s, w in bridges if s.intersects(AREA)],
             start=[round(p0.x, 1), round(p0.y, 1), round(math.atan2(p1.x - p0.x, -(p1.y - p0.y)), 3)])
os.makedirs(OUT, exist_ok=True)
world["bytes"] = len(blob)
json.dump(world, open(os.path.join(OUT, "wereld.json"), "w"), separators=(",", ":"), ensure_ascii=False)
open(os.path.join(OUT, "wereld.bin"), "wb").write(blob)
im.resize((800, 800)).point(lambda v: v * 28).save(os.path.join(A.bron, "controle.png"))
print("json", os.path.getsize(os.path.join(OUT, "wereld.json")) // 1024, "kB; bin", len(blob) // 1024, "kB")
