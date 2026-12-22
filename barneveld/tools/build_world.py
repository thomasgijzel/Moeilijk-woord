"""Bouwt data/wereld.json + data/data.json (gzip in base64) uit de opgehaalde kaartdata.

Gebruik: python build_world.py BRONMAP [--grootte 1200]
Vereist: pip install shapely pyproj numpy scipy pillow mapbox_earcut tifffile imagecodecs

BRONMAP bevat de uitvoer van download_overture.py en download_nl.py (zelfde --lat, --lon, --grootte).

Alles staat in meters in Rijksdriehoekscoordinaten (EPSG:28992) ten opzichte van
het midden: x = oost, z = zuid, y = omhoog. De viewer weet niets van de bronnen;
wie een betere bron toevoegt, hoeft alleen dit script aan te passen.
"""
import argparse, base64, collections, gzip, json, logging, math, os, random, shutil
import mapbox_earcut as earcut
import numpy as np
import tifffile
from scipy import ndimage
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import split, substring, transform, unary_union
from shapely.prepared import prep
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



def bgt(name):
    """Geldige BGT-objecten in lokale meters (de API levert ook vervallen versies)."""
    for f in json.load(open(os.path.join(A.bron, f"bgt_{name}.json"))):
        p = f["properties"]
        if p.get("eind_registratie") or p.get("status") != "bestaand" or p.get("relatieve_hoogteligging", 0) < 0: continue
        g = transform(lambda x, y, z=None: (np.asarray(x) - CX, CY - np.asarray(y)), shape(f["geometry"]))
        if not g.is_valid: g = g.buffer(0)
        if g.intersects(AREA): yield g, p


asf_osm = unary_union(surf["asfalt"])
surf = collections.defaultdict(list, streep=surf["streep"])
TEGEL = {"tegels": "stoep", "betonstraatstenen": "beton", "gebakken klinkers": "klinker", "asfalt": "asfalt", "cementbeton": "asfalt",
         "grasklinkers": "beton", "beton element": "beton", "kunststof": "speel"}
heesters, parkeer = [], []
for g, p in bgt("wegdeel"):
    fys, fn = p.get("plus_fysiek_voorkomen"), p["functie"]
    k = TEGEL.get(fys) or ("beton" if p["fysiek_voorkomen"].startswith(("open", "gesloten")) else "zandpad")
    if fn == "fietspad" and k in ("asfalt", "klinker", "beton"): k = "fietspad"
    if fn == "voetpad" and k == "beton": k = "stoep"
    if fn == "parkeervlak":
        parkeer += polys(g)
        if k == "beton": k = "parkeer"
    surf["dek" if p.get("relatieve_hoogteligging", 0) > 0 and k == "zandpad" else k].append(g)
for g, p in bgt("ondersteunendwegdeel"):
    k = TEGEL.get(p.get("plus_fysiek_voorkomen"))
    if k: surf["stoep" if k == "beton" else k].append(g)
for g, p in bgt("onbegroeidterreindeel"):
    k = TEGEL.get(p.get("plus_fysiek_voorkomen"))
    if k: surf[k].append(g)
for g, p in bgt("overbruggingsdeel"): surf["dek"].append(g)
groen = []
for g, p in bgt("begroeidterreindeel"):
    v = p.get("plus_fysiek_voorkomen")
    if v in ("heesters", "bodembedekkers", "planten", "struikrozen", "bosplantsoen") or p["fysiek_voorkomen"] in ("struiken", "houtwal"): heesters.append((g, v))
    else: groen += polys(g)
surf["gras"] = groen
surf["water"] = [g for g, p in bgt("waterdeel") if not p["type"].startswith("greppel")]
surf["oever"] = [g for g, p in bgt("ondersteunendwaterdeel")]
asf = unary_union(surf["asfalt"])
surf["streep"] = [g.intersection(asf) for g in surf["streep"]]

# volgorde = tekenvolgorde (later ligt boven eerder); wat hier niet in zit toont de luchtfoto
ORDER = ["gras", "oever", "water", "dek", "zandpad", "speel", "stoep", "beton", "parkeer", "klinker", "asfalt", "fietspad", "streep"]
merged = {k: unary_union(surf[k]).intersection(AREA).simplify(0.03) for k in ORDER if surf[k]}

# ---------------------------------------------------------------- gebouwen
T_HOUSE, T_SHED, T_FLAT, T_HALL = 0, 1, 2, 3
osm = [(q, p.get("class")) for g, p in load("building") if p.get("class") for q in polys(g)]
otree = STRtree([q for q, _ in osm])
rtree = STRtree([l for l, _ in road_lines])


def rect_axes(g):
    r = np.array(g.minimum_rotated_rectangle.exterior.coords)[:3]
    e1, e2 = r[1] - r[0], r[2] - r[1]
    l1, l2 = np.hypot(*e1), np.hypot(*e2)
    return ((e1 / l1, l1), (e2 / l2, l2)) if l1 >= l2 else ((e2 / l2, l2), (e1 / l1, l1))


def vlakken(f):
    """Dak- en muurvlakken (LoD 2.2) van een pand, y = hoogte boven maaiveld."""
    tr, vs = f["transform"], np.array(f["vertices"], dtype=float)
    vs = vs * tr["scale"] + tr["translate"]
    at = next(o["attributes"] for o in f["CityObjects"].values() if o["type"] == "Building")
    out = []
    for o in f["CityObjects"].values():
        for g in o.get("geometry", []):
            if g["type"] != "Solid" or str(g["lod"]) != "2.2": continue
            for shell, sem in zip(g["boundaries"], g["semantics"]["values"]):
                for face, k in zip(shell, sem):
                    t = g["semantics"]["surfaces"][k]
                    if t["type"] == "GroundSurface": continue
                    rings = [np.c_[vs[r][:, 0] - CX, vs[r][:, 2] - (at["b3_h_maaiveld"] or 0), CY - vs[r][:, 1]] for r in face]
                    out.append((t["type"] == "RoofSurface", t.get("on_footprint_edge", True), rings))
    lod0 = next((g for o in f["CityObjects"].values() for g in o.get("geometry", []) if str(g["lod"]) == "0"), None)
    foot = unary_union([Polygon(np.c_[vs[r[0]][:, 0] - CX, CY - vs[r[0]][:, 1]]).buffer(0) for r in lod0["boundaries"]]) if lod0 else Polygon()
    return at, out, foot


blds = []
for f in json.load(open(os.path.join(A.bron, "bag3d.json"))):
    at, faces, foot = vlakken(f)
    if foot.is_empty or not faces or not AREA.contains(foot.centroid): continue
    if "gebruik" not in (at.get("status") or "gebruik") and "verbouw" not in at["status"].lower(): continue
    h = max(r[0][:, 1].max() for d, _, r in faces if d) if any(d for d, _, r in faces) else 3
    c, a = None, foot.area
    for j in otree.query(foot.centroid, "intersects"): c = osm[j][1]
    if c in ("industrial", "commercial", "retail", "sports_centre") and a > 150: t = T_HALL
    elif h < 4.6 and a < 75: t = T_SHED
    elif c in ("apartments", "school", "public", "office", "church") or a > 330 and h > 7: t = T_FLAT
    elif a > 330: t = T_HALL
    else: t = T_HOUSE
    blds.append(dict(g=foot, t=t, h=h, faces=faces, jaar=at.get("oorspronkelijkbouwjaar") or 1980))


def zadeldak(g):
    """Vlakken voor een huis waarvan alleen de plattegrond bekend is (nieuwer dan de hoogtemeting)."""
    (ax, l1), (ay, l2) = rect_axes(g)
    goot, schuin = (2.7, False) if g.area < 40 else (5.6, l2 < 13)
    mc = np.array(g.minimum_rotated_rectangle.centroid.coords[0]); half = l2 / 2; rise = min(half * .9, 4.4) if schuin else 0
    H = lambda x, z: goot + rise * max(0, 1 - abs((np.array([x, z]) - mc) @ ay) / half)
    delen = polys(split(g, LineString([mc - ax * 90, mc + ax * 90]))) if schuin else [g]
    out = [(True, True, [np.array([(x, H(x, z), z) for x, z in (q.coords[:-1] if q.is_ccw != (k == 0) else q.coords[::-1][:-1])])
                         for k, q in enumerate([d.exterior, *d.interiors])]) for d in delen]
    nok = LineString([mc - ax * 90, mc + ax * 90])
    ring = list(g.exterior.coords) if g.exterior.is_ccw else list(g.exterior.coords)[::-1]
    for (x0, z0), (x1, z1) in zip(ring[:-1], ring[1:]):
        boven = [(x1, H(x1, z1), z1), (x0, H(x0, z0), z0)]
        k = LineString([(x0, z0), (x1, z1)]).intersection(nok) if schuin else None
        if k is not None and k.geom_type == "Point": boven.insert(1, (k.x, H(k.x, k.y), k.y))
        out.append((False, True, [np.array([(x0, 0, z0), (x1, 0, z1), *boven])]))
    return out, goot + rise


bekend = STRtree([b["g"] for b in blds]); extra = 0
for g, p in load("building"):
    if (p.get("sources") or [{}])[0].get("dataset") != "OpenStreetMap": continue
    for q in polys(g.simplify(.05)):
        if not 6 < q.area < 400 or not AREA.contains(q.centroid) or len(bekend.query(q.buffer(-.6), "intersects")): continue
        fc, h = zadeldak(q)
        blds.append(dict(g=q, t=T_SHED if q.area < 40 else T_HOUSE, h=h, faces=fc, jaar=2023)); extra += 1
print("aangevuld uit OpenStreetMap:", extra)
tree = STRtree([b["g"] for b in blds])
groep = list(range(len(blds)))                   # panden die elkaar raken en even oud zijn: zelfde steen


def wortel(i):
    while groep[i] != i: i = groep[i]
    return i


for i, b in enumerate(blds):
    for j in tree.query(b["g"], "dwithin", .25):
        if j > i and abs(blds[j]["jaar"] - b["jaar"]) <= 1: groep[wortel(int(j))] = wortel(i)


class Mesh:
    """Losse vlakken; per hoekpunt: positie (cm), muurmaat (cm) en eigenschappen."""
    def __init__(s): s.v, s.m, s.i = [], [], []

    def add(s, pts, tris, meta):
        n = len(s.v)
        s.v += pts; s.m += meta; s.i += [n + int(t) for t in tris]


walls, roofs = collections.defaultdict(Mesh), collections.defaultdict(Mesh)
key = lambda x, z: (min(int((x + HALF) // CHUNK), int(A.grootte // CHUNK) - 1), min(int((z + HALF) // CHUNK), int(A.grootte // CHUNK) - 1))


def vlak3d(m, rings, uv, meta):
    """Driehoekt een vlak via zijn 2D-projectie uv; de normaal volgt uit de CityJSON-volgorde (tegen de klok in, buitenzijde)."""
    pts, q = np.vstack(rings), np.vstack(uv)
    t = earcut.triangulate_float64(q, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3)
    if not len(t): return
    kruis = lambda a, b_: np.stack([a[:, 1] * b_[:, 2] - a[:, 2] * b_[:, 1], a[:, 2] * b_[:, 0] - a[:, 0] * b_[:, 2], a[:, 0] * b_[:, 1] - a[:, 1] * b_[:, 0]], 1)
    r = rings[0] - rings[0][0]; nrm = kruis(r, np.roll(r, -1, 0)).sum(0)   # Newell; (oost, hoog, zuid) draait net zo als RD
    a, b_, c = pts[t[:, 0]], pts[t[:, 1]], pts[t[:, 2]]
    fl = kruis(b_ - a, c - a) @ nrm < 0
    t = np.where(fl[:, None], t[:, ::-1], t)
    m.add([tuple(p) for p in pts], t.ravel(), meta)


muren = 0
for n, b in enumerate(blds):
    c = np.array(b["g"].centroid.coords[0]); ch = key(*c)
    seed = (wortel(n) * 37 + int(b["jaar"])) % 251
    era = 0 if b["jaar"] < 1945 else 1 if b["jaar"] < 1972 else 2 if b["jaar"] < 1990 else 3 if b["jaar"] < 2008 else 4
    gevels = []
    for dak, rand, rings in b["faces"]:
        if dak:
            r = rings[0]; vlak_ = np.ptp(r[:, 1]) < .4
            i0, i1 = r[r[:, 1].argmax()], r[r[:, 1].argmin()]
            d = np.array([i1[0] - i0[0], i1[2] - i0[2]]); d = d / (np.hypot(*d) or 1)
            meta = [((p[0] - i0[0]) * -d[1] + (p[2] - i0[2]) * d[0], i0[1] - p[1], 0, 0, int(not vlak_), b["t"], seed, era) for q in rings for p in q]
            vlak3d(roofs[ch], rings, [q[:, [0, 2]] for q in rings], meta)
            continue
        r = rings[0]; dx = r[:, None, [0, 2]] - r[None, :, [0, 2]]; dd = np.hypot(dx[..., 0], dx[..., 1])
        i, j = np.unravel_index(dd.argmax(), dd.shape); L = dd[i, j]
        if L < .04: continue
        o, u = r[j, [0, 2]], dx[i, j] / L
        us = [(q[:, [0, 2]] - o) @ u for q in rings]
        top = lambda s_: max([p[1] for p, k in zip(r, us[0]) if abs(k - s_) < .15], default=0)
        eave, base = min(top(0), top(L)), r[:, 1].min()
        gevels.append(dict(r=rings, u=us, L=L, eave=max(0, min(eave, 300)), base=max(0, base), rand=rand, m=(o + u * L / 2)))
    voor, best = None, 1e9                       # voordeur: brede gevel op de grond, dicht bij een weg
    if b["t"] == T_HOUSE:
        for g in gevels:
            if g["L"] < 3 or g["base"] > .6 or g["eave"] < 2.4: continue
            p = Point(*g["m"])
            if len(tree.query(p, "dwithin", .2)) > 1: continue
            d = road_lines[rtree.nearest(p)][0].distance(p) - min(g["L"], 7) * .6
            if d < best: voor, best = g, d
    for g in gevels:
        fl = 2 if g is voor else 0 if b["t"] == T_SHED or g["L"] < 1.7 or not g["rand"] and g["eave"] - g["base"] < 2.3 else 1
        if fl == 1 and b["t"] == T_HOUSE and g["r"][0][:, 1].max() - g["eave"] > 1.2: fl = 0     # kopgevel blijft dicht
        meta = [(u, p[1], g["L"], g["eave"], fl | era << 2, b["t"], seed, min(255, int(g["base"] * 10))) for q, us in zip(g["r"], g["u"]) for p, u in zip(q, us)]
        vlak3d(walls[ch], g["r"], [np.c_[us, q[:, 1]] for q, us in zip(g["r"], g["u"])], meta); muren += 1
print("gebouwen", len(blds), collections.Counter(b["t"] for b in blds), "muren", muren)

# ---------------------------------------------------------------- bomen, heggen
logging.getLogger("tifffile").setLevel(logging.CRITICAL)
dsm, dtm = (tifffile.imread(os.path.join(A.bron, k + ".tif")).astype(float) for k in ("dsm", "dtm"))
AN = dsm.shape[0]; AR = A.grootte / AN           # rij 0 = noord, dus rij loopt met z mee
leeg = (dtm < -50) | (dtm > 100)
dtm = dtm[tuple(ndimage.distance_transform_edt(leeg, return_distances=False, return_indices=True))]
chm = np.where((dsm < -50) | (dsm > 100), 0, dsm - ndimage.gaussian_filter(dtm, 3))
chm = ndimage.median_filter(chm, 3)              # haalt draden en palen weg


def masker(geoms, n=AN):
    m = Image.new("1", (n, n)); d = ImageDraw.Draw(m); k = n / A.grootte
    for g in geoms:
        for p in polys(g): d.polygon([((x + HALF) * k, (z + HALF) * k) for x, z in p.exterior.coords], fill=1)
    return np.asarray(m)


foto = np.zeros((A.grootte, A.grootte, 3), np.uint8)     # 1 m per pixel, voor de kleur van bomen
nb = A.grootte // CHUNK
for x in range(nb):
    for y in range(nb):
        im_ = Image.open(os.path.join(A.bron, "foto", f"{x}_{y}.jpg")).convert("RGB").resize((CHUNK, CHUNK), Image.BOX)
        foto[y * CHUNK:(y + 1) * CHUNK, x * CHUNK:(x + 1) * CHUNK] = np.asarray(im_)
kleur = lambda x, z: [int(v) for v in foto[min(A.grootte - 1, int(z + HALF)), min(A.grootte - 1, int(x + HALF))]]
cel = lambda v: min(AN - 1, max(0, int((v + HALF) / AR)))

btree = STRtree([b["g"] for b in blds])
paved = unary_union([merged[k] for k in ("asfalt", "klinker", "beton", "parkeer", "fietspad", "stoep") if k in merged])
gebouwd = masker([b["g"].buffer(.9) for b in blds])
vrij_ = np.where(gebouwd, 0, chm)
trees, staat = [], np.zeros((AN, AN), bool)      # x, z, hoogte, soort (0 boom, 1 struik)
for g, p in bgt("vegetatieobject_punt"):         # gemeentebomen op hun echte plek
    if not AREA.contains(g): continue
    r, c = cel(g.y), cel(g.x)
    h = vrij_[max(0, r - 5):r + 6, max(0, c - 5):c + 6].max()
    trees.append((g.x, g.y, min(24, h) if h > 2.5 else random.uniform(3.5, 5), 0)); staat[r, c] = True
eigen = len(trees)
vrij_ = np.where((ndimage.distance_transform_edt(~staat) * AR < 2.8), 0, vrij_)
glad = ndimage.gaussian_filter(vrij_, 1.6)       # overige bomen: toppen in het hoogtemodel
top = (glad == ndimage.maximum_filter(glad, footprint=np.hypot(*np.mgrid[-6:7, -6:7]) <= 6)) & (glad > 2.2) & (vrij_ > 2.5)
gr = lambda q: q[1] >= q[0] - 4 and q[1] > q[2] + 2      # groen in de foto, geen schuurtje of bus
for r, c in np.argwhere(top):
    x, z = (c + .5) * AR - HALF, (r + .5) * AR - HALF
    if vrij_[r, c] > 6 or gr(kleur(x, z)): trees.append((x, z, min(26, vrij_[r, c]), 0))
uit_ahn = len(trees) - eigen
weg = masker(polys(paved.buffer(.3)))
laag = np.where(gebouwd | weg | (chm < .6) | (chm > 2.4), 0, chm)     # tuinstruiken en heggen
for r, c in np.argwhere((laag == ndimage.maximum_filter(laag, 5)) & (laag > 0)):
    x, z = (c + random.random()) * AR - HALF, (r + random.random()) * AR - HALF
    if gr(kleur(x, z)): trees.append((x, z, laag[r, c] * 1.08, 1))
tuin = len(trees) - eigen - uit_ahn
for g, v in heesters:                            # plantvakken
    for p in polys(g.intersection(AREA).buffer(-.25)):
        x0, z0, x1, z1 = p.bounds; pp = prep(p)
        for _ in range(int((x1 - x0) * (z1 - z0) / (2.4 if v == "heesters" else 3.2))):
            x, z = random.uniform(x0, x1), random.uniform(z0, z1)
            if pp.contains(Point(x, z)) and not gebouwd[cel(z), cel(x)]:
                h = random.uniform(.7, 1.25) if v in ("heesters", None, "bosplantsoen") else random.uniform(.3, .55)
                trees.append((x, z, h, 1))
print("bomen", eigen, "uit hoogtemodel", uit_ahn, "tuinstruiken", tuin, "plantvakken", len(trees) - eigen - uit_ahn - tuin)

hedges = [ln for g, p in load("infrastructure") if p.get("class") == "hedge" for ln in lines(g.intersection(AREA))]
hekken = [ln for g, p in bgt("scheiding_lijn") if p["type"] == "hek" for ln in lines(g.intersection(AREA)) if ln.length > .5]
masten = [(g.x, g.y) for g, p in bgt("paal") if p.get("plus_type") == "lichtmast" and AREA.contains(g)]

autos = []                                       # geparkeerde auto's in echte parkeervakken (bezetting is willekeurig)
for p in parkeer:
    if not AREA.contains(p): continue
    (u, l1), (v, l2) = rect_axes(p); c = np.array(p.minimum_rotated_rectangle.centroid.coords[0]); pp = prep(p.buffer(.35))
    if l2 < 1.7 or l1 < 4: continue
    if l2 >= 4.3: vak, lang, dw = 2.5, v, l1     # haaks naast elkaar
    else: vak, lang, dw = 6.0, u, l1      # achter elkaar
    k = max(1, int(dw / vak + .2)) if l2 >= 4.3 or l1 >= 6 else 1
    for i in range(k):
        q = c + u * ((i + .5) * dw / k - dw / 2)
        if l2 > 6.5 and vak == 2.5: continue
        car = Polygon([q + lang * a * 2 + np.array([-lang[1], lang[0]]) * b_ * .8 for a, b_ in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
        if random.random() < .55 and pp.contains(car) and not len(btree.query(car, "intersects")):
            autos.append((*q, math.atan2(lang[0], -lang[1]) + random.choice((0, math.pi)) + random.gauss(0, .02), random.randrange(100), car))
print("hekken", len(hekken), "lantaarns", len(masten), "auto's", len(autos))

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
CODE = dict(gras=1, oever=1, water=3, dek=6, speel=1, zandpad=4, stoep=5, beton=6, parkeer=6, klinker=6, fietspad=7, asfalt=8)
for k in ORDER:
    if k in CODE and k in merged: paint(merged[k], CODE[k])
for b in blds: paint(b["g"], 9)
for a in autos: paint(a[4], 10)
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
        cell, c = box(x0, z0, x0 + CHUNK, z0 + CHUNK), dict(x=ox, z=oz, foto=f"data/foto/{cx}_{cz}.jpg", vlak={})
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
world = dict(versie=1, bronKort="© PDOK, 3DBAG, OpenStreetMap, Overture Maps", bron="Luchtfoto, AHN en BGT: PDOK · Gebouwen: 3DBAG (tudelft3d/3DGI) · Straten: © OpenStreetMap-bijdragers, Overture Maps", grootte=A.grootte, blok=CHUNK, rd=[CX, CY], raster=dict(n=N, res=RES, rle=put(rle, "<u2")),
             lagen=[k for k in ORDER if k in merged], blokken=chunks, straten=names,
             bomen=put(np.array([[x * 10, z * 10, h * 10, k, *kleur(x, z)] for x, z, h, k in trees]).ravel(), "<i2"),
             masten=put(np.array(masten).ravel() * 10, "<i2"), autos=put(np.array([[x * 10, z * 10, h * 1000, k] for x, z, h, k, _ in autos]).ravel(), "<i2"),
             hekken=[r1(h) for h in hekken],
             heggen=[r1(h) for h in hedges], bruggen=[dict(l=r1(s), b=w) for s, w in bridges if s.intersects(AREA)],
             start=[round(p0.x, 1), round(p0.y, 1), round(math.atan2(p1.x - p0.x, -(p1.y - p0.y)), 3)])
os.makedirs(OUT, exist_ok=True)
if os.path.abspath(A.bron) != os.path.abspath(OUT): shutil.copytree(os.path.join(A.bron, "foto"), os.path.join(OUT, "foto"), dirs_exist_ok=True)
world["bytes"] = len(blob)
pakket = json.dumps([base64.b64encode(gzip.compress(bytes(blob), 9, mtime=0)).decode()])
world["pakket"] = len(pakket)
json.dump(world, open(os.path.join(OUT, "wereld.json"), "w"), separators=(",", ":"), ensure_ascii=False)
open(os.path.join(OUT, "data.json"), "w").write(pakket)
im.resize((800, 800)).point(lambda v: min(255, v * 25)).save(os.path.join(A.bron, "controle.png"))
print("json", os.path.getsize(os.path.join(OUT, "wereld.json")) // 1024, "kB; bin", len(blob) // 1024, "kB; ingepakt", len(pakket) // 1024, "kB")
