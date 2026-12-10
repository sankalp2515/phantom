"""Bake small, real-data files the website's motion pieces draw from.

Reads only the snapshot the browser already ships (web/data/graph.json.gz) and the
KOI-3132.01 phase fold (analysis/koi3132_phase.npz). Nothing here is invented.

  python web/tools/bake.py
writes web/data/sky.bin, web/data/routes.json, web/data/koi3132.json
"""
import gzip
import json
import math
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web" / "data"
RA0, DEC0 = 19.3777777777777 * 15.0, 44.5


def project(ra, dec):
    r = math.pi / 180
    d, d0, dr = dec * r, DEC0 * r, (ra - RA0) * r
    cosc = math.sin(d0) * math.sin(d) + math.cos(d0) * math.cos(d) * math.cos(dr)
    x = -(math.cos(d) * math.sin(dr)) / cosc / r
    y = (math.cos(d0) * math.sin(d) - math.sin(d0) * math.cos(d) * math.cos(dr)) / cosc / r
    return x, y


def sep_arcsec(a, b):
    r = math.pi / 180
    ra1, d1, ra2, d2 = a[0] * r, a[1] * r, b[0] * r, b[1] * r
    c = math.sin(d1) * math.sin(d2) + math.cos(d1) * math.cos(d2) * math.cos(ra1 - ra2)
    return math.degrees(math.acos(min(1, max(-1, c)))) * 3600


snap = json.load(gzip.open(WEB / "graph.json.gz"))
stars = {s[0]: s for s in snap["stars"]}

# sky.bin: header u32 count, then per star int16 x, int16 y (millidegrees on the tangent plane), uint8 mag*10
out = bytearray(struct.pack("<I", len(snap["stars"])))
for kic, ra, dec, m in snap["stars"]:
    x, y = project(ra, dec)
    out += struct.pack("<hhB", round(x * 1000), round(y * 1000), max(0, min(255, round((m or 16) * 10))))
(WEB / "sky.bin").write_bytes(out)

imaged = {}
for kic, season, module, chan, output, row, col in snap["imaged"]:
    imaged.setdefault(kic, []).append({"season": season, "module": module, "output": output, "row": row, "col": col})


def star(kic):
    s = stars[kic]
    x, y = project(s[1], s[2])
    return {"kic": kic, "ra": s[1], "dec": s[2], "kepmag": s[3], "x": x, "y": y,
            "seasons": sorted(imaged.get(kic, []), key=lambda p: p["season"])}


ROUTES = [
    ("sky", "KOI-3132.01", 9541295, 9541127),
    ("optics", "011911580-01", 11911580, 3644542),
    ("column", "002711606-01", 2711606, 3339563),
]
routes = []
for via, signal, target, source in ROUTES:
    t, s = star(target), star(source)
    routes.append({"via": via, "signal": signal, "target": t, "source": s,
                   "sep": round(sep_arcsec((t["ra"], t["dec"]), (s["ra"], s["dec"])))})
(WEB / "routes.json").write_text(json.dumps({"centre": [RA0, DEC0], "routes": routes}, indent=1))

# KOI-3132.01 folded on the binary's ephemeris; fit koi = a * binary + c (the 2-parameter template)
d = np.load(ROOT / "analysis" / "koi3132_phase.npz")
ph, b, k, e = d["centres"], d["binary"], d["koi"], d["koi_err"]
w = 1 / e**2
A = np.vstack([b, np.ones_like(b)]).T
coef = np.linalg.solve(A.T @ (A * w[:, None]), A.T @ (w * k))
model = A @ coef
chi2 = float(np.sum(((k - model) / e) ** 2))
(WEB / "koi3132.json").write_text(json.dumps({
    "phase": [round(float(x), 4) for x in ph],
    "koi_ppm": [round(float(x) * 1e6, 2) for x in k],
    "koi_err_ppm": [round(float(x) * 1e6, 2) for x in e],
    "binary_scaled_ppm": [round(float(x) * 1e6, 2) for x in model],
    "scale_ppm": round(float(coef[0]) * 1e6, 1),
    "chi2_binary": round(chi2, 1),
}))
print(len(snap["stars"]), "stars;", "scale", coef[0] * 1e6, "ppm; chi2", chi2)
for r in routes:
    print(r["via"], r["signal"], r["sep"], [(p["season"], p["module"], p["col"]) for p in r["target"]["seasons"]],
          [(p["season"], p["module"], p["col"]) for p in r["source"]["seasons"]])
