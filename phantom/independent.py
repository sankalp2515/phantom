"""Independent check against NASA labels that Phantom never sees.

Source: NASA Exoplanet Archive, Kepler cumulative KOI table (data/nasa/koi_cumulative.csv).
For every KOI in the graph we ask Phantom whether a plausible source on another star matches it, then compare with:
  - CONFIRMED planets (should rarely be flagged: a false alarm here costs a real planet),
  - false positives with a centroid offset (koi_fpflag_co): the light was shown, from pixel data, to move off the target.
    This is independent of period matching.
  - false positives with an ephemeris-match flag (koi_fpflag_ec): the DR25 method Phantom re-implements (agreement, not independence).
"""
import csv
import json
import os
import sys
from collections import Counter

import relate

from .vet import vet_signal

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def koi_id(name: str) -> str:
    num = float(name.lstrip("K"))
    return f"KOI-{int(num)}.{name.split('.')[1]}"


def run(db, table):
    con = relate.connect(db, read_only=True)
    groups = Counter()
    flagged = Counter()
    examples = {}
    for r in csv.DictReader(open(table, encoding="utf-8")):
        sid = koi_id(r["kepoi_name"])
        try:
            v = vet_signal(con, sid)
        except KeyError:
            continue
        hit = [s for s in v["suspects"] if s["direction"] == "source" and s["plausible"]]
        disp = r["koi_disposition"]
        keys = [disp]
        if disp == "FALSE POSITIVE":
            if r["koi_fpflag_co"] == "1":
                keys.append("FP centroid offset")
            if r["koi_fpflag_ec"] == "1":
                keys.append("FP ephemeris match")
            if r["koi_fpflag_co"] == "1" and r["koi_fpflag_ec"] != "1":
                keys.append("FP centroid offset, no ephemeris flag")
        for k in keys:
            groups[k] += 1
            if hit:
                flagged[k] += 1
                if k == "CONFIRMED":
                    examples.setdefault(k, []).append({"koi": sid, "suspect": hit[0]["signal"],
                                                       "kic": hit[0]["kic"], "mechanism": hit[0]["mechanism"]})
    con.close()
    out = {k: {"n": groups[k], "flagged": flagged[k], "pct": round(100 * flagged[k] / groups[k], 1)} for k in groups}
    return out, examples


def main(db=None):
    db = db or os.path.join(HERE, "phantom.rl")
    res, ex = run(db, os.path.join(HERE, "data", "nasa", "koi_cumulative.csv"))
    os.makedirs(os.path.join(HERE, "eval"), exist_ok=True)
    json.dump({"groups": res, "confirmed_flagged": ex.get("CONFIRMED", [])},
              open(os.path.join(HERE, "eval", "independent.json"), "w"), indent=1)
    for k, v in sorted(res.items()):
        print(f"{k:42s} {v['flagged']:5d} / {v['n']:5d}  {v['pct']}%")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
