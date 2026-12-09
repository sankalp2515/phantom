"""Build the Phantom graph (a single Relate .rl file) from public Kepler DR25 inputs.

Inputs come from Coughlin's EphemMatch repository (MIT), copied into data/ephemmatch/.
The answer key (Results-Final.txt) is NOT loaded: it lives in data/eval/ and is used only by the eval.

Graph:
  (:Module {id})-[:HAS_OUTPUT]->(:Output {module, output})
  (:Column {key, module, col})-[:NEXT]->(:Column)          adjacent detector columns on one module
  (:Star {kic, ra, dec, kepmag, loc: point})-[:IMAGED_ON {season, module, channel, output, row, col}]->(:Column)
  (:Star)-[:HAS_SIGNAL]->(:Signal {id, src, period, epoch, duration, depth})
Sky routes (light spread, reflections) are found at query time through the point index on Star.loc.
"""
from __future__ import annotations

import argparse
import math
import os
import time
from collections import defaultdict

import relate

from . import queries as Q


HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(HERE, "data", "ephemmatch")


def _f(x: str) -> float:
    try:
        return float(x)
    except ValueError:
        return 0.0


def read_stars(raw: str):
    """One Star per KIC, with up to four seasonal detector positions."""
    stars, ids_to_kic = {}, {}
    for line in open(os.path.join(raw, "KIC-CCD-Params.txt"), encoding="utf-8"):
        p = line.rstrip("\n").split("|")
        if len(p) < 5:
            continue
        oid, kic = p[0], int(p[1])
        ids_to_kic[oid] = kic
        if kic in stars:
            continue
        seasons = []
        if len(p) >= 25:
            for s in range(4):
                ch, mod, out, row, col = (int(_f(x)) for x in p[5 + 5 * s: 10 + 5 * s])
                if mod > 0 and col > 0:
                    seasons.append({"season": s, "channel": ch, "module": mod, "output": out, "row": row, "col": col})
        stars[kic] = {
            "kic": kic,
            "ra": _f(p[2]) * 15.0,  # file gives RA in hours; store degrees
            "dec": _f(p[3]),
            "kepmag": _f(p[4]),
            "seasons": seasons,
        }
    return stars, ids_to_kic


def read_signals(raw: str, ids_to_kic: dict, stars: dict):
    """Signals with epochs in BJD-2454900, durations in hours, depths as fractions (EphemMatch conventions)."""
    sig = []

    def add(sid, kic, period, epoch, dur, depth, src):
        if kic in stars and period > 0:
            sig.append({"id": sid, "kic": kic, "period": period, "epoch": epoch,
                        "duration": dur, "depth": max(depth, 1e-6), "src": src})

    for line in open(os.path.join(raw, "TCEInput.txt")):
        p = line.split()
        if len(p) >= 6:
            add(p[0], int(p[1]), float(p[2]), float(p[3]) - 67.0, float(p[4]), float(p[5]) / 1e6, "TCE")
    for line in open(os.path.join(raw, "KOIInput.txt")):
        p = line.split()
        if len(p) >= 6:
            add("KOI-" + p[0], int(p[1]), float(p[2]), float(p[3]), float(p[4]), float(p[5]), "KOI")
    for line in open(os.path.join(raw, "KEBInput.txt")):
        p = line.split()
        if len(p) >= 6:
            per = float(p[2])
            add("KEB-" + p[0], int(p[1]), per, float(p[3]) - 54900.0, float(p[4]) * per * 24.0, float(p[5]), "KEB")
    seen = defaultdict(int)
    for line in open(os.path.join(raw, "GEBInput.txt")):
        p = line.split()
        if len(p) >= 7 and p[0] in ids_to_kic:
            per, ep = float(p[4]), float(p[5]) - 2454900.0
            while ep < 0:
                ep += per
            # RR Lyrae is listed once per trial period (its period wanders); keep ids unique
            seen[p[0]] += 1
            sid = "GEB-" + p[0] + ("" if seen[p[0]] == 1 else f"~{seen[p[0]]}")
            add(sid, ids_to_kic[p[0]], per, ep, 0.0, float(p[6]), "GEB")
    return sig


def build(db_path: str, raw: str = RAW) -> dict:
    t0 = time.time()
    stars, ids_to_kic = read_stars(raw)
    signals = read_signals(raw, ids_to_kic, stars)

    cols = defaultdict(lambda: [10**9, -1])
    for s in stars.values():
        for p in s["seasons"]:
            c = cols[p["module"]]
            c[0], c[1] = min(c[0], p["col"]), max(c[1], p["col"])
    outputs = sorted({(p["module"], p["output"]) for s in stars.values() for p in s["seasons"]})

    if os.path.exists(db_path):
        os.remove(db_path)
    con = relate.connect(db_path)
    con.autocommit = False

    def batch(q, rows, n=5000):
        for i in range(0, len(rows), n):
            con.execute(q, {"rows": rows[i:i + n]})
        con.commit()

    for stmt in Q.SCHEMA:
        con.execute(stmt)
    con.commit()

    # Detector hardware
    batch(Q.LOAD_MODULES, sorted(cols))
    batch(Q.LOAD_OUTPUTS, [{"m": m, "o": o} for m, o in outputs])
    col_rows, next_rows = [], []
    for m, (lo, hi) in sorted(cols.items()):
        for c in range(lo, hi + 1):
            col_rows.append({"key": f"{m}-{c}", "m": m, "c": c})
            if c < hi:
                next_rows.append({"a": f"{m}-{c}", "b": f"{m}-{c + 1}"})
    batch(Q.LOAD_COLUMNS, col_rows)
    batch(Q.LOAD_NEXT, next_rows)

    # Sky and signals
    batch(Q.LOAD_STARS, [{k: s[k] for k in ("kic", "ra", "dec", "kepmag")} for s in stars.values()])
    imaged = [{"kic": s["kic"], "key": f'{p["module"]}-{p["col"]}', **p}
              for s in stars.values() for p in s["seasons"]]
    batch(Q.LOAD_IMAGED, imaged)
    batch(Q.LOAD_SIGNALS, signals)
    con.close()
    stats = {"stars": len(stars), "signals": len(signals), "columns": len(col_rows), "imaged_on": len(imaged),
             "outputs": len(outputs), "seconds": round(time.time() - t0, 1)}
    return stats


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Build the Phantom Relate store from public Kepler inputs")
    ap.add_argument("--db", default=os.path.join(HERE, "phantom.rl"))
    a = ap.parse_args()
    print(build(a.db))
