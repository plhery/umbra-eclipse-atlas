# /// script
# requires-python = ">=3.14"
# dependencies = ["numpy", "numcodecs", "urllib3"]
# ///
"""Usual weather around an eclipse date, for the whole globe, over 2006 to 2025.

A day is clear when total cloud cover at the hour of the eclipse is 30% or less.
Source: ERA5 (Copernicus Climate Change Service), read from Google's public ARCO-ERA5 copy.
Usage: uv run data/clouds.py <date> <hours from midnight UTC> <days around the date>
       uv run data/clouds.py 2027-08-02 9,10,11 -7,-6,-5,-4,-3,-2,-1,0,1,2,3,4,5,6,7
Writes data/build/clouds-<date>-<hour>.npy (percent of clear days, uint8) and warm-<date>-<hour>.npy
(mean temperature in Celsius, int8), both 721 x 1440, north first, from 0 E. `node data/hours.ts` lists the hours.
"""
import sys, datetime as dt, pathlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np, urllib3, numcodecs

date = dt.date.fromisoformat(sys.argv[1]); hours = [int(h) for h in sys.argv[2].split(",")]
around = [int(d) for d in (sys.argv[3] if len(sys.argv) > 3 else "-6,0,6").split(",")]
YEARS = range(2006, 2026)
BASE = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
out = pathlib.Path(__file__).parent / "build"; out.mkdir(exist_ok=True)
http = urllib3.PoolManager(maxsize=12, retries=urllib3.Retry(6, backoff_factor=1, status_forcelist=[500, 502, 503, 504]))
epoch = dt.datetime(1900, 1, 1)

def field(name, when):
    i = int((when - epoch).total_seconds() // 3600)
    r = http.request("GET", f"{BASE}/{name}/{i}.0.0", timeout=60)
    if r.status != 200: raise SystemExit(f"{name} {when}: HTTP {r.status}")
    return np.frombuffer(numcodecs.blosc.decompress(r.data), "<f4").reshape(721, 1440)

def mean(path, name, days, of, kind):
    if path.exists(): return
    total = np.zeros((721, 1440), np.float64)
    with ThreadPoolExecutor(8) as ex:
        for a in ex.map(lambda w: of(field(name, w)), days, buffersize=16): total += a
    np.save(path, np.round(total / len(days)).astype(kind)); print(path.name, len(days), "days", flush=True)

for h in hours:
    at = [dt.datetime(y, date.month, date.day) + dt.timedelta(hours=h) for y in YEARS]
    mean(out / f"clouds-{date}-{h:02d}.npy", "total_cloud_cover", [w + dt.timedelta(d) for w in at for d in around], lambda a: (a <= 0.30) * 100.0, np.uint8)
    mean(out / f"warm-{date}-{h:02d}.npy", "2m_temperature", at, lambda a: a - 273.15, np.int8)
