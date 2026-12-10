"""Evaluate Phantom for TESS on every TOI, with a control for chance matches.

  python -m phantom.tess_eval            # writes eval/tess.json and prints the summary

1. Every open TOI (TFOPWG PC, APC or none) is vetted; verdicts are counted and every
   "contamination suspected" is listed.
2. Resolved cases: TOIs TFOPWG has already dispositioned FP/FA whose comment says the signal belongs to another
   star ("same signal/ephemeris as", "true signal source", "event is actually on", "retired as NEB"). Phantom should
   find a same-clock neighbour for them, without reading the comment.
3. Control: the same open TOIs with the transit time moved by half a period. Any "contamination suspected" there is
   a chance match; the count estimates the false-match rate.
"""
from __future__ import annotations

import json
import os
import re
from collections import Counter

from . import tess

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# TFOPWG comments that name the star the signal really belongs to
RESOLVED = re.compile(r"same (signal|ephemeris|period|event)|true (signal )?source|event is actually on|"
                      r"is the source|signal is on|source is", re.I)
NAMED = re.compile(r"TIC[ -]?(\d{5,})|TOI[ -]?(\d+(?:\.\d+)?)", re.I)


def main(db=tess.DEFAULT_DB, out=os.path.join(HERE, "eval", "tess.json")):
    con = tess.connect(db)
    rows = con.execute("MATCH (t:Star)-[:HAS_SIGNAL]->(s:Signal {src: 'TOI'}) "
                       "RETURN s.id AS id, s.disposition AS d, s.comment AS c ORDER BY s.id").fetchall()
    open_ids = [r["id"] for r in rows if r["d"] in tess.OPEN]
    stars = {r["id"]: r["star"] for r in con.execute(
        "MATCH (t:Star)-[:HAS_SIGNAL]->(s:Signal {src: 'TOI'}) RETURN s.id AS id, t.id AS star").fetchall()}
    resolved = {}
    for r in rows:
        if r["d"] in ("FP", "FA") and RESOLVED.search(r["c"] or ""):
            named = set()
            for tic, toi in NAMED.findall(r["c"]):
                if tic:
                    named.add("TIC " + tic)
                elif ("TOI-" + toi if "." in toi else "TOI-" + toi + ".01") in stars:
                    named.add(stars["TOI-" + toi if "." in toi else "TOI-" + toi + ".01"])
            named.discard(stars[r["id"]])
            in_graph = {n for n in named if n in set(stars.values())}
            if in_graph:
                resolved[r["id"]] = in_graph
    verdicts, flagged, control = Counter(), [], Counter()
    for tid in open_ids:
        r = tess.vet_toi(con, tid)
        verdicts[r["verdict"]] += 1
        if r["verdict"] == "contamination suspected":
            m = r["matches"][0]
            flagged.append({"toi": tid, "tic": r["tic"], "disposition": r["disposition"], "source": m["star"],
                            "source_signal": m["signal"], "source_kind": m["src"], "source_disposition": m["disposition"],
                            "sep": m["sep"], "ratio": m["ratio"], "psig": m["psig"], "tsig": m["tsig"],
                            "resid_h": m["resid_h"], "needed_depth": m["needed_depth"], "why": r["why"]})
        c = tess.vet(con, r["period"], r["epoch"] + r["period"] / 2, r["depth"], r["ra"], r["dec"], r["tmag"],
                     exclude=tid, own_star="TIC " + str(r["tic"]))
        control[c["verdict"]] += 1
    found = []
    for tid, named in resolved.items():
        r = tess.vet_toi(con, tid)
        found.append(tid if [m for m in r["matches"] if m["tsig"] is not None and m["star"] in named] else None)
    res = {"open_tois": len(open_ids), "verdicts": dict(verdicts), "flagged": flagged,
           "control_half_period_shift": dict(control),
           "resolved_cases": len(resolved), "resolved_found": sum(1 for x in found if x),
           "resolved_missed": [t for t, x in zip(resolved, found) if not x]}
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(res, f, indent=1)
    print(f"open TOIs vetted: {res['open_tois']}")
    for v, n in verdicts.most_common():
        print(f"  {n:5d}  {v}")
    print(f"control (transit time moved half a period): {dict(control)}")
    print(f"TFOPWG-resolved cases naming a source star in the graph: {res['resolved_found']} / {res['resolved_cases']} "
          f"found by Phantom (same clock, on the named star)")
    return res


if __name__ == "__main__":
    main()
