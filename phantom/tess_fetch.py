"""Fetch the public inputs for Phantom's TESS store into data/tess/ (run once; the results are committed).

  python -m phantom.tess_fetch            # TOI table from ExoFOP, then Gaia DR3 eclipsing binaries near every TOI

Sources:
  ExoFOP-TESS TOI table   https://exofop.ipac.caltech.edu/tess/download_toi.php?sort=toi&output=csv
  Gaia DR3                gaiadr3.vari_eclipsing_binary joined to gaiadr3.gaia_source (ESA Gaia archive TAP)
Only the standard library is used.
"""
from __future__ import annotations

import csv
import io
import os
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "data", "tess")
TOI_URL = "https://exofop.ipac.caltech.edu/tess/download_toi.php?sort=toi&output=csv"
TAP = "https://gea.esac.esa.int/tap-server/tap/sync"
RADIUS_DEG = 0.05  # 3 arcmin: TESS pixels are 21", apertures and NEB searches reach ~2.5'
COLS = ("g.source_id, g.ra, g.dec, g.phot_g_mean_mag, eb.frequency, eb.frequency_error, eb.reference_time, "
        "eb.derived_primary_ecl_phase, eb.derived_primary_ecl_phase_error, eb.derived_primary_ecl_depth, "
        "eb.derived_secondary_ecl_phase, eb.derived_secondary_ecl_depth, eb.derived_primary_ecl_duration, "
        "eb.global_ranking")


def radec(r: dict) -> tuple[float, float]:
    ra, de = r["RA"], r["Dec"]
    if ":" in ra:
        h, m, s = map(float, ra.split(":"))
        sign = -1 if de.strip().startswith("-") else 1
        d, m2, s2 = map(float, de.strip().lstrip("+-").split(":"))
        return 15 * (h + m / 60 + s / 3600), sign * (d + m2 / 60 + s2 / 3600)
    return float(ra), float(de)


def fetch_toi() -> str:
    path = os.path.join(OUT, "toi.csv")
    with urllib.request.urlopen(TOI_URL, timeout=120) as resp:
        data = resp.read()
    with open(path, "wb") as f:
        f.write(data)
    return path


def _tap(query: str) -> list[list[str]]:
    body = urllib.parse.urlencode({"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "QUERY": query}).encode()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(TAP, data=body), timeout=240) as resp:
                return list(csv.reader(io.StringIO(resp.read().decode("utf-8"))))
        except Exception as e:  # the archive drops connections under load; retry
            if attempt == 3:
                raise
            print(f"  retry after {e}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    return []


def fetch_gaia_ebs(toi_path: str, batch: int = 60) -> str:
    pts = sorted({radec(r) for r in csv.DictReader(open(toi_path, encoding="utf-8"))})
    path = os.path.join(OUT, "gaia_eb.csv")
    cache = os.path.join(OUT, ".gaia_cache")   # one file per batch, so an interrupted fetch resumes
    os.makedirs(cache, exist_ok=True)
    seen, header = {}, None
    for i in range(0, len(pts), batch):
        part = os.path.join(cache, f"{i:06d}.csv")
        if os.path.exists(part):
            rows = list(csv.reader(open(part, encoding="utf-8")))
            header = header or rows[0]
            for r in rows[1:]:
                seen[r[0]] = r
            continue
        cones = " OR ".join(f"1=CONTAINS(POINT('ICRS',g.ra,g.dec),CIRCLE('ICRS',{ra:.6f},{de:.6f},{RADIUS_DEG}))"
                            for ra, de in pts[i:i + batch])
        rows = _tap(f"SELECT {COLS} FROM gaiadr3.vari_eclipsing_binary AS eb "
                    f"JOIN gaiadr3.gaia_source AS g USING (source_id) WHERE {cones}")
        header = header or rows[0]
        with open(part, "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerows(rows)
        for r in rows[1:]:
            seen[r[0]] = r
        if i % (batch * 20) == 0:
            print(f"  {i}/{len(pts)} positions, {len(seen)} binaries", file=sys.stderr)
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        for k in sorted(seen):
            w.writerow(seen[k])
    return path


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    toi = os.path.join(OUT, "toi.csv") if "--keep-toi" in sys.argv else fetch_toi()
    print("TOI table:", toi)
    print("Gaia eclipsing binaries:", fetch_gaia_ebs(toi))
