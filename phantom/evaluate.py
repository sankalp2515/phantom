"""Evaluation: can Phantom name the star a contaminated signal really came from?

Labels: Kepler DR25 ephemeris-match results (Thompson et al. 2018), data/eval/Results-Final.txt.
1,859 contaminated Kepler signals, each with the published source star and mechanism.
The labels are never loaded into the graph.

Arms (same period/epoch test and ranking everywhere; only the set of stars considered differs)
  G   graph: Phantom. Sky, optics and detector routes in the Relate graph.
  G'  graph, star treated as uncatalogued: position estimated from other stars only.
  T   timing only: every catalogued signal with a matching ephemeris, no geometry.
  B   sky cone with the brightness-scaled reach (no detector knowledge).
  A   sky cone of 60 arcsec, the usual quick check.

Same period/epoch test in every arm; only the set of reachable stars differs.
Note: the labels come from the same physical method Phantom encodes, so agreement measures a
faithful implementation; the value is in A/B vs G and in the independent centroid check.
"""
from __future__ import annotations

import argparse
import json
import os
import time
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict

import relate

from . import physics as ph
from .build import RAW, read_signals, read_stars
from .vet import prf_plausible, vet, vet_signal

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_labels(path):
    out = []
    for line in open(path, encoding="utf-8", errors="replace"):
        if line.startswith("#") or not line.strip():
            continue
        r = line.split()
        out.append({"child": r[0], "child_kic": int(r[1]), "source": r[2], "source_kic": int(r[3]),
                    "sep": float(r[5]), "mechanism": r[11], "flag": int(r[12])})
    return out


def match(p_a, e_a, p_b, e_b, sid_b=None):
    """The DR25 period/epoch test, flat Python (used by the cone baselines)."""
    pshort, plong = sorted((p_a, p_b))
    if plong / pshort >= ph.MAX_RATIO:
        return None
    prat = round(plong / pshort)
    psig = abs(prat * pshort - plong) / (ph.PF1 * pshort ** ph.PF2)
    dt = (e_b - e_a) if p_b < p_a else (e_a - e_b)
    tsig = abs(dt - round(dt / pshort) * pshort) / (2 ** 0.5 * ph.TF1 * pshort ** ph.TF2)
    if psig < ph.P_SIGMA and (tsig < ph.T_SIGMA or any(str(sid_b).startswith(x) for x in ph.NO_EPOCH_MATCH)):
        return psig + tsig
    return None


def _rank(hits):
    hits.sort()
    seen, ranked = set(), []
    for *_, k in hits:
        if k not in seen:
            seen.add(k)
            ranked.append(k)
    return ranked


def cone(stars, by_kic, c, radius_fn, max_radius):
    """A/B: stars inside a sky radius, same period/epoch test, same ranking as the graph."""
    t = stars[c["kic"]]
    hits = []
    for kic, s in stars.items():
        if kic == t["kic"] or abs(s["dec"] - t["dec"]) * 3600 > max_radius:
            continue
        sep = ph.sky_sep(t["ra"], t["dec"], s["ra"], s["dec"])
        if sep > radius_fn(t, s):
            continue
        for g in by_kic.get(kic, ()):
            sc = match(c["period"], c["epoch"], g["period"], g["epoch"], g["id"])
            if sc is not None:
                echo = g["depth"] < c["depth"]
                if echo:
                    ok = prf_plausible(s["kepmag"], t["kepmag"], g["depth"], c["depth"], sep)
                else:
                    ok = prf_plausible(t["kepmag"], s["kepmag"], c["depth"], g["depth"], sep)
                hits.append((not ok, echo, -g["depth"], sc, kic))
    return _rank(hits)


def timing_only(sigs_sorted, periods, c):
    """T: no geometry at all. Every catalogued signal whose period/epoch match (any harmonic up to 50:1),
    ranked by depth. Strong on accuracy when labels come from timing; says nothing about how light got there."""
    period = c["period"]
    width = ph.P_SIGMA * ph.PF1 * period ** ph.PF2
    idx = set()
    for n in range(1, int(ph.MAX_RATIO) + 1):
        for centre, rad in ((period * n, width * n ** ph.PF2), (period / n, width / n)):
            idx.update(range(bisect_left(periods, centre - rad), bisect_right(periods, centre + rad)))
    hits = []
    for i in idx:
        g = sigs_sorted[i]
        if g["kic"] == c["kic"]:
            continue
        sc = match(period, c["epoch"], g["period"], g["epoch"], g["id"])
        if sc is not None:
            hits.append((g["depth"] < c["depth"], -g["depth"], sc, g["kic"]))
    return _rank(hits)


ARMS = ["G graph", "G' graph, star treated as uncatalogued", "T timing only, no geometry",
        "B sky cone, brightness-scaled", "A sky cone, 60 arcsec"]


def run(db, labels_path, limit=None, out=None):
    labels = load_labels(labels_path)
    stars, ids = read_stars(RAW)
    sigs = read_signals(RAW, ids, stars)
    sig_by_id = {s["id"]: s for s in sigs}
    by_kic = defaultdict(list)
    for s in sigs:
        by_kic[s["kic"]].append(s)
    sigs_sorted = sorted(sigs, key=lambda g: g["period"])
    periods = [g["period"] for g in sigs_sorted]
    labels = [l for l in labels if l["child"] in sig_by_id]
    if limit:
        labels = labels[:limit]
    max_reach = max(ph.prf_reach(s["kepmag"]) for s in stars.values())

    con = relate.connect(db, read_only=True)
    res = defaultdict(lambda: defaultdict(Counter))
    mech_agree, times, cases = Counter(), [], []
    for l in labels:
        m, c = l["mechanism"], sig_by_id[l["child"]]
        ts = stars[c["kic"]]
        t0 = time.time()
        r = vet_signal(con, l["child"])
        times.append(time.time() - t0)
        ranked = list(dict.fromkeys((s["kic"], s["mechanism"]) for s in r["suspects"]))
        graph = list(dict.fromkeys(k for k, _ in ranked))
        # As if the star had never been catalogued: its own entry is ignored and its position is
        # estimated from other stars only.
        r2 = vet(con, c["kic"], c["period"], c["epoch"], c["depth"], exclude=l["child"],
                 ra=ts["ra"], dec=ts["dec"], kepmag=ts["kepmag"], as_uncatalogued=True)
        est = list(dict.fromkeys(s["kic"] for s in r2["suspects"]))
        rankings = {
            ARMS[0]: graph, ARMS[1]: est, ARMS[2]: timing_only(sigs_sorted, periods, c),
            ARMS[3]: cone(stars, by_kic, c, lambda a, b: max(ph.prf_reach(a["kepmag"]), ph.prf_reach(b["kepmag"])), max_reach),
            ARMS[4]: cone(stars, by_kic, c, lambda a, b: 60.0, 60.0),
        }
        cohorts = ["ALL", m] + (["clean (DR25 flag 0)"] if l["flag"] == 0 else ["ambiguous parent (flag 1-3)"])
        for arm, ranking in rankings.items():
            for bucket in cohorts:
                cnt = res[arm][bucket]
                cnt["n"] += 1
                cnt["hit1"] += bool(ranking) and ranking[0] == l["source_kic"]
                cnt["hit5"] += l["source_kic"] in ranking[:5]
                cnt["stars"] += len(ranking)
        if l["source_kic"] in graph:
            got = dict(ranked)[l["source_kic"]]
            mech_agree["agree" if got == m else f"{m}->{got}"] += 1
        cases.append({"child": l["child"], "mechanism": m, "flag": l["flag"], "source_kic": l["source_kic"],
                      "graph_top": graph[:3], "timing_top": rankings[ARMS[2]][:3], "verdict": r["verdict"]})
    con.close()
    summary = {
        "labels": len(labels),
        "note": ("Labels are DR25 ephemeris-match attributions (Thompson et al. 2018), produced by the method Phantom "
                 "re-implements: agreement shows a faithful implementation, not new-candidate accuracy. Flag 0 rows "
                 "have an identified parent; flag 1-3 rows have an uncertain one."),
        "arms": {a: {b: {"n": cnt["n"], "hit1": cnt["hit1"], "hit5": cnt["hit5"],
                         "hit1_pct": round(100 * cnt["hit1"] / cnt["n"], 1), "hit5_pct": round(100 * cnt["hit5"] / cnt["n"], 1),
                         "mean_candidate_stars": round(cnt["stars"] / cnt["n"], 2)}
                     for b, cnt in sorted(res[a].items())} for a in ARMS},
        "mechanism_agreement": dict(mech_agree),
        "graph_ms_median": round(1000 * sorted(times)[len(times) // 2], 1),
        "graph_ms_p95": round(1000 * sorted(times)[int(len(times) * 0.95)], 1),
    }
    if out:
        with open(out, "w", encoding="utf-8") as f:
            json.dump({"summary": summary, "cases": cases}, f, indent=1)
    return summary


def table(summary):
    cols = ["ALL", "clean (DR25 flag 0)", "Direct-PRF", "Col-Anomaly", "Cross-Talk", "Reflection"]
    lines = ["| Arm | " + " | ".join(f"{m}: Hit@1 (Hit@5)" for m in cols) + " | stars to check |",
             "|---|" + "---|" * (len(cols) + 1)]
    for arm, v in summary["arms"].items():
        cells = []
        for m in cols:
            cnt = v.get(m)
            cells.append("-" if not cnt else f"{cnt['hit1']}/{cnt['n']} ({cnt['hit5_pct']}%)")
        lines.append(f"| {arm} | " + " | ".join(cells) + f" | {v['ALL']['mean_candidate_stars']} |")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=os.path.join(HERE, "phantom.rl"))
    ap.add_argument("--labels", default=os.path.join(HERE, "data", "eval", "Results-Final.txt"))
    ap.add_argument("--limit", type=int)
    ap.add_argument("--out", default=os.path.join(HERE, "eval", "results.json"))
    a = ap.parse_args(argv)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    s = run(a.db, a.labels, a.limit, a.out)
    print(table(s))
    print(json.dumps({k: v for k, v in s.items() if k != "arms"}, indent=1))


if __name__ == "__main__":
    main()
