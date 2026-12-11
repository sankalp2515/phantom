"""`phantom verify`: one command that rechecks what the README and the site claim, against your copy of the graphs.

About 20 seconds. Each line prints PASS or FAIL; the exit code is 1 if anything fails. It checks:
  - the Kepler store: checksum and node and relationship counts;
  - the headline Kepler answers, re-run live: KOI-3132.01, the 1,990" column case (4 of 4 seasons), Kepler-10 b,
    and the epoch regression (matching, shifted and missing epochs give three different verdicts);
  - the TESS store's counts and the six TESS leads plus TOI-3142.01, re-run live, and the half-period control on them;
  - that the committed evaluation files hold the numbers the README quotes.
The full evaluations themselves take longer: `phantom eval` (about 10 minutes) and `python -m phantom.tess_eval`.
"""
from __future__ import annotations

import json
import os

import relate

from . import report, tess
from . import vet as V
from .family import detector_path

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEPLER_SHA16 = "adc004b8f5e8b31d"
TESS_LEADS = {"TOI-3063.01": "5258610764422238208", "TOI-3143.01": "5853391820057551616",
              "TOI-3258.01": "5190786869949701248", "TOI-4870.01": "5409588485596696832",
              "TOI-4876.01": "5352014650847002368", "TOI-5008.01": "5958084289208324992"}


def _count(con, q):
    return dict(con.execute(q).fetchall()[0])["n"]


def run(db: str = os.path.join(HERE, "phantom.rl"), tess_db: str = tess.DEFAULT_DB) -> bool:
    results = []

    def check(name, ok, detail=""):
        results.append(ok)
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""))

    # ---- Kepler store
    sha = report._sha16(db)
    check("phantom.rl checksum", sha == KEPLER_SHA16, f"sha256 {sha}")
    con = relate.connect(db, read_only=True)
    n = {k: _count(con, q) for k, q in {
        "stars": "MATCH (s:Star) RETURN count(s) AS n", "signals": "MATCH (g:Signal) RETURN count(g) AS n",
        "columns": "MATCH (c:Column) RETURN count(c) AS n",
        "positions": "MATCH (:Star)-[r:IMAGED_ON]->(:Column) RETURN count(r) AS n"}.items()}
    check("Kepler graph counts", n == {"stars": 19803, "signals": 48790, "columns": 23155, "positions": 77792}, str(n))

    # ---- headline Kepler answers, re-run
    r = V.vet_signal(con, "KOI-3132.01")
    top = r["suspects"][0] if r["suspects"] else {}
    check("KOI-3132.01 -> contamination suspected from KIC 9541127, 132\"",
          r["verdict"] == "contamination suspected" and top.get("kic") == 9541127 and round(top.get("sep", 0)) == 132)
    r = V.vet_signal(con, "002711606-01")
    top = r["suspects"][0] if r["suspects"] else {}
    seasons = [p for p in detector_path(con, 2711606, 3339563) if p.get("hops") == 0]
    check("002711606-01 -> KIC 3339563, 1,990\" away along a CCD column, 4 of 4 seasons",
          r["verdict"] == "contamination suspected" and top.get("kic") == 3339563 and top.get("mechanism") == "Col-Anomaly"
          and len({p["season"] for p in seasons}) == 4, f"{len(seasons)} seasons with zero column hops")
    k10 = dict(kic=11904151, period=0.83749133, depth=192)
    v1 = V.vet(con, epoch=131.574756, **k10)["verdict"]
    v2 = V.vet(con, epoch=131.99, **k10)["verdict"]
    v3 = V.vet(con, epoch=None, **k10)["verdict"]
    check("epoch regression on Kepler-10 b: matching / shifted / missing epoch",
          (v1, v2, v3) == ("known signal", "no known conflict detected", "insufficient evidence"), f"{v1} / {v2} / {v3}")

    # ---- TESS store and leads, re-run
    tc = tess.connect(tess_db)
    tn = (_count(tc, "MATCH (s:Star) RETURN count(s) AS n"), _count(tc, "MATCH (g:Signal) RETURN count(g) AS n"))
    check("TESS graph counts", tn == (12288, 16832), f"{tn[0]:,} stars, {tn[1]:,} signals")
    for toi, gaia in TESS_LEADS.items():
        r = tess.vet_toi(tc, toi)
        lead = [m for m in r["matches"] if m["star"] == f"Gaia DR3 {gaia}" and m["plausible"] and m["tsig"] is not None]
        check(f"{toi} -> contamination suspected from Gaia DR3 {gaia}", r["verdict"] == "contamination suspected" and bool(lead))
        half = tess.vet(tc, r["period"], r["epoch"] + r["period"] / 2, r["depth"], r["ra"], r["dec"], r["tmag"],
                        exclude=toi, own_star="TIC " + str(r["tic"]))["verdict"]
        check(f"{toi} control: transit time moved half a period -> not suspected", half != "contamination suspected", half)
    r = tess.vet_toi(tc, "TOI-3142.01")
    check("TOI-3142.01 -> eclipsing binary at this position", r["verdict"] == "eclipsing binary at this position")

    # ---- committed evaluation files hold the README's numbers
    ev = json.load(open(os.path.join(HERE, "eval", "results.json")))["summary"]["arms"]
    g, t = ev["G graph"]["clean (DR25 flag 0)"], ev["T timing only, no geometry"]["clean (DR25 flag 0)"]
    check("eval/results.json: 1,566 of 1,567; 3.29 vs 22.27 candidate stars",
          (g["hit1"], g["n"], g["mean_candidate_stars"], t["mean_candidate_stars"]) == (1566, 1567, 3.29, 22.27))
    ind = json.load(open(os.path.join(HERE, "eval", "independent.json")))["groups"]
    check("eval/independent.json: 0 of 2,741 confirmed planets flagged",
          (ind["CONFIRMED"]["flagged"], ind["CONFIRMED"]["n"]) == (0, 2741))
    te = json.load(open(os.path.join(HERE, "eval", "tess.json")))
    check("eval/tess.json: 6 suspected, 0 in the half-period control",
          len(te["flagged"]) == 6 and te["control_half_period_shift"].get("contamination suspected", 0) == 0)
    ab = os.path.join(HERE, "eval", "agent_ab", "results.json")
    if os.path.exists(ab):
        s = json.load(open(ab))["summary"]
        print(f"INFO  agent A/B (recorded, not re-run): graph {s['graph']['correct']}/{s['graph']['n']}, "
              f"web {s['web']['correct']}/{s['web']['n']}")

    ok = all(results)
    print(f"\n{sum(results)} of {len(results)} checks passed" + ("" if ok else "  <- see FAIL lines"))
    return ok
