"""Haalt Nederlandse open data op: luchtfoto en AHN-hoogtes (PDOK), BGT (PDOK) en 3DBAG.

Gebruik: python download_nl.py UITVOERMAP [--lat .. --lon .. --grootte 1200]
Vereist: pip install pyproj, en curl. Wat al opgehaald is, wordt overgeslagen.
"""
import argparse, json, os, subprocess, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer

ap = argparse.ArgumentParser()
ap.add_argument("uit")
ap.add_argument("--lat", type=float, default=52.128)
ap.add_argument("--lon", type=float, default=5.578)
ap.add_argument("--grootte", type=int, default=1200)
ap.add_argument("--pixels", type=int, default=1024, help="luchtfoto: pixels per blok van 200 m")
A = ap.parse_args()
CX, CY = (round(v) for v in Transformer.from_crs(4326, 28992, always_xy=True).transform(A.lon, A.lat))
H, CHUNK = A.grootte // 2, 200
RD = "http://www.opengis.net/def/crs/EPSG/0/28992"
os.makedirs(os.path.join(A.uit, "foto"), exist_ok=True)


def get(url, tries=5):
    for i in range(tries):
        try:
            return subprocess.run(["curl", "-sSf", "-m", "60", url], check=True, capture_output=True).stdout
        except Exception as e:
            if i == tries - 1: raise RuntimeError(f"{url}: {e}")
            time.sleep(2 ** i)


def klaar(name):
    return os.path.exists(os.path.join(A.uit, name))


def save(name, data):
    with open(os.path.join(A.uit, name), "wb") as f: f.write(data)


def foto(c):
    x, y = c
    if klaar(f"foto/{x}_{y}.jpg"): return
    x0, y1 = CX - H + x * CHUNK, CY + H - y * CHUNK       # blok (0,0) ligt noordwest
    q = dict(service="WMS", version="1.3.0", request="GetMap", layers="Actueel_orthoHR", styles="", crs="EPSG:28992",
             bbox=f"{x0},{y1 - CHUNK},{x0 + CHUNK},{y1}", width=A.pixels, height=A.pixels, format="image/jpeg")
    d = get("https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?" + urllib.parse.urlencode(q))
    if d[:2] != b"\xff\xd8": raise RuntimeError(d[:300])
    save(f"foto/{x}_{y}.jpg", d)


def ahn(k):
    if klaar(k + ".tif"): return
    save(k + ".tif", get(f"https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&version=2.0.1&request=GetCoverage&coverageId={k}_05m"
                         f"&subset=x({CX - H},{CX + H})&subset=y({CY - H},{CY + H})&format=image/tiff"))


def bgt(col):
    if klaar(f"bgt_{col}.json"): return
    q = {"f": "json", "limit": 1000, "crs": RD, "bbox-crs": RD, "bbox": f"{CX - H},{CY - H},{CX + H},{CY + H}"}
    url, out = f"https://api.pdok.nl/lv/bgt/ogc/v1/collections/{col}/items?" + urllib.parse.urlencode(q), []
    while url:
        d = json.loads(get(url)); out += d["features"]
        url = next((l["href"] for l in d.get("links", []) if l["rel"] == "next"), None)
    save(f"bgt_{col}.json", json.dumps(out).encode())
    print(col, len(out), flush=True)


def bag(c):
    x, y = c; out, off = [], 1
    b = f"{CX - H + x * CHUNK},{CY - H + y * CHUNK},{CX - H + (x + 1) * CHUNK},{CY - H + (y + 1) * CHUNK}"
    while True:                                           # offset en numberMatched tellen pand en pand-deel apart
        d = json.loads(get(f"https://api.3dbag.nl/collections/pand/items?bbox={b}&limit=100&offset={off}"))
        if not d.get("features"): break
        for f in d["features"]: f["transform"] = d["metadata"]["transform"]
        out += d["features"]; off += 100
        if off > d["numberMatched"]: break
    n = len({f["id"] for f in out})
    if out and n * 2 < d["numberMatched"] - 1: print("let op: blok", c, "mist panden", n, d["numberMatched"])
    return out


cells = [(x, y) for x in range(A.grootte // CHUNK) for y in range(A.grootte // CHUNK)]
with ThreadPoolExecutor(8) as ex:
    jobs = [ex.submit(ahn, k) for k in ("dsm", "dtm")]
    jobs += [ex.submit(bgt, c) for c in ("wegdeel", "waterdeel", "begroeidterreindeel", "onbegroeidterreindeel", "ondersteunendwegdeel",
                                         "ondersteunendwaterdeel", "overbruggingsdeel", "vegetatieobject_punt", "scheiding_lijn", "paal")]
    jobs += [ex.submit(foto, c) for c in cells]
    for j in jobs: j.result()
if not klaar("bag3d.json"):
    with ThreadPoolExecutor(3) as ex:
        panden = {f["id"]: f for r in ex.map(bag, cells) for f in r}
    save("bag3d.json", json.dumps(list(panden.values())).encode())
    print("panden", len(panden))
