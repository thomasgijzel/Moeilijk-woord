"""Haalt open kaartdata (Overture Maps, o.a. OpenStreetMap) op voor het gebied.

Gebruik: python download_overture.py UITVOERMAP [west,zuid,oost,noord]
Vereist: pip install pyarrow shapely
"""
import json, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import pyarrow.compute as pc
import pyarrow.dataset as ds
from pyarrow.fs import S3FileSystem
import shapely

BUCKET = "overturemaps-us-west-2"
TYPES = {"segment": "transportation", "building": "buildings", "building_part": "buildings",
         "water": "base", "land_use": "base", "land": "base", "land_cover": "base",
         "infrastructure": "base"}

out = sys.argv[1]
W, S, E, N = map(float, (sys.argv[2] if len(sys.argv) > 2 else "5.5660,52.1205,5.5900,52.1365").split(","))
os.makedirs(out, exist_ok=True)

xml = urllib.request.urlopen(f"https://{BUCKET}.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/").read().decode()
release = sorted(re.findall(r"release/([\d.\-]+)/", xml))[-1]
print("release", release)
proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
fs = S3FileSystem(anonymous=True, region="us-west-2", **({"proxy_options": proxy} if proxy else {}))


def clean(v):
    if isinstance(v, dict): return {k: clean(x) for k, x in v.items() if x is not None}
    if isinstance(v, list): return [clean(x) for x in v]
    return v if isinstance(v, (str, int, float, bool)) else str(v)


def get(t):
    d = ds.dataset(f"{BUCKET}/release/{release}/theme={TYPES[t]}/type={t}/", filesystem=fs, format="parquet")
    b = lambda k: pc.field("bbox", k)
    f = (b("xmin") < E) & (b("xmax") > W) & (b("ymin") < N) & (b("ymax") > S)
    rows = d.to_table(filter=f).to_pylist()
    feats = [{"type": "Feature", "geometry": json.loads(shapely.to_geojson(shapely.from_wkb(r.pop("geometry")))),
              "properties": clean({k: v for k, v in r.items() if k != "bbox" and v is not None})} for r in rows]
    with open(os.path.join(out, t + ".geojson"), "w") as fh:
        json.dump({"type": "FeatureCollection", "release": release, "features": feats}, fh)
    print(t, len(feats), flush=True)


with ThreadPoolExecutor(4) as ex:
    list(ex.map(get, TYPES))
