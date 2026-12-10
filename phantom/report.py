"""A reproducible evidence report for one vetting result.

`vet()` answers "is this dip from another star?". Before anyone commits follow-up time, the person reviewing
the candidate also needs to know what was checked, how solid each piece is, which look-alike signals were
considered and dropped, and what to check next. This module adds exactly that, from the same graph, and adds
no new scientific judgement: the verdict, ranking and tolerances are `vet()`'s.

The output is deterministic for a given input, graph file and code revision (no timestamps), so two people
can regenerate the same report and compare them.
"""
from __future__ import annotations

import hashlib
import importlib.metadata
import math
import os
import subprocess

from . import physics as ph
from .queries import SAME_CLOCK

SEASONS = (0, 1, 2, 3)
INTERNAL_TO_BKJD = 67.0           # internal epochs are BJD - 2454900; BKJD is BJD - 2454833
SAME_CLOCK_SIGMA = 2 * ph.P_SIGMA  # list near misses out to twice the DR25 period tolerance
SAME_CLOCK_LIMIT = 10
EPHEMMATCH_COMMIT = "9178ff30c5916d3459c63a222abf6f6f42cd713b"
_HASHES: dict = {}

ROUTE_PHRASE = {
    "Direct-PRF": "light spreading across the sky",
    "Col-Anomaly": "charge bleeding along a shared detector column",
    "Cross-Talk": "readout electronics leaking into the target's output",
    "Reflection": "a reflection through the optics",
}


def _sigmas(period, epoch, p2, e2):
    """DR25 period and epoch residuals in sigma for a 1:1 pair (epoch sigma None when no epoch was given)."""
    pshort = min(period, p2)
    psig = abs(period - p2) / (ph.PF1 * pshort ** ph.PF2)
    if epoch is None or e2 is None:
        return psig, None
    dt = e2 - epoch
    tsig = abs(dt - round(dt / pshort) * pshort) / (math.sqrt(2.0) * ph.TF1 * pshort ** ph.TF2)
    return psig, tsig


def _bearing(ra1, dec1, ra2, dec2) -> float:
    """Position angle of star 2 seen from star 1, degrees east of north."""
    r1, d1, r2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    y = math.sin(r2 - r1) * math.cos(d2)
    x = math.cos(d1) * math.sin(d2) - math.sin(d1) * math.cos(d2) * math.cos(r2 - r1)
    return round(math.degrees(math.atan2(y, x)) % 360.0)


def _sha16(path: str) -> str | None:
    key = os.path.abspath(path)
    if key not in _HASHES:
        if not os.path.exists(path):
            return None
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        _HASHES[key] = h.hexdigest()[:16]
    return _HASHES[key]


def _code_revision() -> str | None:
    here = os.path.dirname(os.path.abspath(__file__))
    try:
        sha = subprocess.run(["git", "rev-parse", "--short=12", "HEAD"], cwd=here, capture_output=True,
                             text=True, timeout=5).stdout.strip()
        if not sha:
            return None
        dirty = subprocess.run(["git", "status", "--porcelain", "--", "."], cwd=here, capture_output=True,
                               text=True, timeout=5).stdout.strip()
        return sha + (" + uncommitted changes in phantom/" if dirty else "")
    except (OSError, subprocess.SubprocessError):
        return None


def _version(dist: str) -> str | None:
    try:
        return importlib.metadata.version(dist)
    except importlib.metadata.PackageNotFoundError:
        return None


def _phantom_version() -> str | None:
    """Installed package version, or the checkout's pyproject.toml when run from source."""
    v = _version("phantom-vet")
    if v:
        return v
    toml = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "pyproject.toml")
    try:
        with open(toml, encoding="utf-8") as f:
            for line in f:
                if line.startswith("version"):
                    return line.split("=", 1)[1].strip().strip('"') + " (source checkout)"
    except OSError:
        pass
    return None


def _coverage(res: dict) -> list[dict]:
    by_season = {p["season"]: p for p in res["target"]["positions"]}
    out = []
    for s in SEASONS:
        p = by_season.get(s)
        if p is None:
            out.append({"season": s, "status": "none"})
            continue
        row = {"season": s, "status": "estimated" if p.get("estimated") else "measured",
               "module": p["module"], "output": p["output"], "row": p["row"], "col": p["col"]}
        if p.get("estimated"):
            row["neighbours_fitted"] = p.get("n")
        out.append(row)
    return out


def _top_source(res: dict) -> dict | None:
    for s in res["suspects"]:
        if s["direction"] in ("source", "unknown") and s["plausible"]:
            return s
    return None


def _same_clock(con, res: dict, exclude: set) -> dict:
    """Every catalogued signal at the same period (1:1) anywhere in the graph, and why each one was not
    named: its timing is outside DR25's tolerance, or no sky, optics or detector route links the two stars,
    or its depth makes it physically unlikely."""
    period, epoch = res["period"], res["epoch"]
    width = SAME_CLOCK_SIGMA * ph.PF1 * period ** ph.PF2
    kic = res["kic"] if res["kic"] is not None else -1
    rows = con.execute(SAME_CLOCK, {"lo": period - width, "hi": period + width, "kic": int(kic)}).fetchall()
    t = res["target"]
    reach_t = ph.prf_reach(t["kepmag"] or 0.0)
    out = []
    for r in rows:
        if r["signal"] in exclude:
            continue
        psig, tsig = _sigmas(period, epoch, r["period"], r["epoch"])
        sep = ph.sky_sep(t["ra"], t["dec"], r["ra"], r["dec"])
        if psig >= ph.P_SIGMA:
            why = f"period differs by {psig:.1f} sigma (DR25 limit {ph.P_SIGMA:g})"
        elif tsig is not None and tsig >= ph.T_SIGMA and not any(r["signal"].startswith(x) for x in ph.NO_EPOCH_MATCH):
            why = f"transit times differ by {tsig:.1f} sigma (DR25 limit {ph.T_SIGMA:g})"
        else:
            reach = max(reach_t, ph.prf_reach(r["kepmag"] or 0.0))
            why = (f"timing matches, but no route: {sep:.0f}\" away (light-spread reach {reach:.0f}\"), "
                   "not within 5 detector columns in any checked season, not at the mirrored position")
        out.append({"signal": r["signal"], "src": r["src"], "kic": r["kic"], "sep": round(sep, 1),
                    "period": r["period"], "psig": round(psig, 2),
                    "tsig": None if tsig is None else round(tsig, 2), "ruled_out_because": why})
    out.sort(key=lambda x: (x["psig"] + (x["tsig"] or 0.0), x["signal"]))
    return {"window_sigma": SAME_CLOCK_SIGMA, "harmonics": "1:1 only", "total": len(out),
            "shown": out[:SAME_CLOCK_LIMIT]}


def _uncertainty(res: dict, top: dict | None, coverage: list[dict]) -> list[str]:
    u = []
    measured = sum(c["status"] == "measured" for c in coverage)
    estimated = [c for c in coverage if c["status"] == "estimated"]
    if estimated:
        u.append(f"Detector positions for {len(estimated)} season(s) are estimated from catalogued neighbours, "
                 "not measured. In leave-one-out tests 98% of estimates land within 2 pixels; 1.6% land on the "
                 "wrong readout output near CCD edges.")
    placed = measured + len(estimated)
    if placed == 0:
        u.append("No season has a detector position, so no detector route (column bleed, cross-talk) was tested.")
    elif placed < 4:
        u.append(f"Only {placed} of 4 seasons have a detector position; detector routes in the other seasons were "
                 "not tested.")
    if res["epoch"] is None:
        u.append("No transit epoch was given, so only the period was compared. Timing was not tested.")
    if top is not None:
        if top["tsig"] is None and res["epoch"] is not None:
            u.append(f"{top['signal']} is matched on period alone (its catalogued epoch is unreliable, as in DR25).")
        others = {s["kic"] for s in res["suspects"]
                  if s["plausible"] and s["direction"] in ("source", "unknown")} - {top["kic"]}
        if others:
            u.append(f"{len(others)} other star(s) also have a plausible matching signal; the ranking prefers the "
                     "deepest signal, as DR25 does, but does not exclude them.")
        u.append(f"Timing residuals for the suspected source: period {top['psig']} sigma, epoch "
                 f"{'not tested' if top['tsig'] is None else str(top['tsig']) + ' sigma'} (DR25 limit 5 each).")
    u.append("Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded "
             "eclipsing binary is invisible to it; pixel-level analysis is needed for that.")
    u.append("This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.")
    return u


def _next_checks(res: dict, top: dict | None, coverage: list[dict], bearing: int | None) -> list[str]:
    v = res["verdict"]
    t = res["target"]
    if v == "contamination suspected" and top is not None:
        name = f"KIC {top['kic']}"
        if top["mechanism"] == "Direct-PRF":
            return [f"Reconstruct in-transit difference images from the target pixel files (or measure the centroid "
                    f"shift). If {name} is the source, the in-transit light moves toward it: position angle {bearing} deg, "
                    f"{top['sep']:.0f}\" away.",
                    f"Fold {name}'s light curve on the candidate's period and epoch; check whether the candidate's "
                    "dip is a scaled copy of its eclipse, including any out-of-eclipse variation.",
                    "Only if both checks fail to implicate it: proceed to follow-up of the target itself."]
        if top["mechanism"] in ("Col-Anomaly", "Cross-Talk"):
            shared = sorted({r["season"] for r in top["routes"] if r["via"] == "column"})
            seasons = ", ".join(str(s) for s in shared)
            checks = [f"Check the target pixels at {name}'s eclipse times. It is {top['sep']:.0f}\" away, outside the "
                      "target's aperture, so a centroid shift will not point at it; look for the dip lying along the "
                      f"shared detector column (seasons {seasons}) rather than centred on the target.",
                      f"Fold {name}'s light curve on the candidate's period and epoch and compare eclipse shape and "
                      "duration with the candidate's dip."]
            if len(shared) < len([c for c in coverage if c["status"] != "none"]):
                checks.append("Compare the dip depth season by season: a detector echo should appear only in the "
                              f"seasons where the stars share a column ({seasons}).")
            else:
                checks.append("The stars share a column in every season with a position, so a season-by-season "
                              "depth comparison cannot separate the two explanations here.")
            return checks
        return [f"Check the target pixel files for a ghost image of {name} (mirrored through the field centre); "
                f"fold {name}'s light curve on the candidate's ephemeris and compare shapes."]
    if v == "insufficient evidence" and not t["positions"]:
        return ["Phantom has no Kepler detector position for this star, so detector routes were not tested (sky and "
                "optics routes were). Confirm the star was on Kepler's silicon (coordinates, Kepler field). For a TESS target, "
                "Phantom does not apply: use pixel-level source localisation and a nearby-star check instead."]
    if v == "insufficient evidence" and top is not None:
        return [f"Supply the transit epoch. The period alone matches {top['signal']} on KIC {top['kic']} via "
                f"{ROUTE_PHRASE.get(top['mechanism'], top['mechanism'])}; the epoch decides whether it is the source."]
    if v == "insufficient evidence" and "already catalogued on KIC" in res["why"]:
        return ["Supply the transit epoch. The period matches a signal already catalogued on this star; the epoch "
                "decides whether this is that event or a new one at the same period."]
    if v == "conflicting evidence":
        return ["A matching signal exists on a star that can reach this one, but the depths make it an unlikely "
                "source. Check both catalogued depths (dilution, mis-assigned depth), then run a centroid or "
                "difference-image test before follow-up."]
    if v == "known signal":
        return ["This period is already catalogued on the same star. Compare your fit with that catalogue entry "
                "before treating it as new."]
    checks = ["No catalogued star with a route to this one shares the period and epoch. The remaining risk is a "
              "neighbour with no catalogued signal: check the target pixel files (centroid or difference image) for "
              "light from neighbours within the aperture."]
    if any(c["status"] == "estimated" for c in coverage):
        checks.append("Detector positions were estimated; if the star lies near a CCD edge, confirm its module and "
                      "output from the pixel files before relying on the detector-route result.")
    checks.append("Then a statistical false-positive assessment; ask for telescope time only after both.")
    return checks


def build(con, res: dict, inputs: dict, db_path: str) -> dict:
    """Evidence report for a `vet()` / `vet_signal()` result. `inputs` is what the user typed (for the record)."""
    top = _top_source(res)
    coverage = _coverage(res)
    exclude = {s["signal"] for s in res["suspects"]} | ({res["signal"]} if res.get("signal") else set())
    t = res["target"]
    source, bearing = None, None
    if top is not None:
        # suspect rows carry the separation but not coordinates
        pos = con.execute("MATCH (s:Star {kic: $k}) RETURN s.ra AS ra, s.dec AS dec", {"k": top["kic"]}).fetchall()[0]
        bearing = _bearing(t["ra"], t["dec"], pos["ra"], pos["dec"])
        source = {k: top[k] for k in ("kic", "signal", "src", "mechanism", "sep", "kepmag", "depth", "ratio",
                                      "psig", "tsig", "direction")}
        source["route"] = ROUTE_PHRASE.get(top["mechanism"], top["mechanism"])
        source["position_angle_deg"] = bearing
        source["depth_ratio"] = None if not res["depth"] else round(top["depth"] / res["depth"], 1)
        source["column_routes"] = [{"season": r["season"], "columns_apart": abs(r["dcol"]),
                                    "rows_apart": abs(r["drow"]), "different_output": r["xout"]}
                                   for r in sorted(top["routes"], key=lambda r: r["season"]) if r["via"] == "column"]
        source["role"] = "suspected source" if res["verdict"] == "contamination suspected" else "period-only match"
    stars, signals = (con.execute(q).fetchall()[0]["n"] for q in
                      ("MATCH (s:Star) RETURN count(s) AS n", "MATCH (g:Signal) RETURN count(g) AS n"))
    report = {
        "report_version": 1,
        "question": "Is this dip from the target star, or from another star's light reaching it?",
        "inputs": inputs,
        "interpreted": {"kic": res["kic"], "period_days": res["period"],
                        "epoch_bkjd": None if res["epoch"] is None else round(res["epoch"] + INTERNAL_TO_BKJD, 6),
                        "depth_ppm": None if res["depth"] is None else round(res["depth"] * 1e6, 3),
                        "ra_deg": t["ra"], "dec_deg": t["dec"], "kepmag": t["kepmag"],
                        "target_in_graph": bool(t.get("catalogued"))},
        "verdict": res["verdict"],
        "why": res["why"],
        "suspected_source": source,
        "coverage": {"seasons": coverage,
                     "routes_checked": [
                         "sky: every catalogued star whose light-spread radius reaches the target",
                         "optics: stars at the target's position mirrored through the field centre (100\" tolerance)",
                         "detector: stars within 5 columns on the same module in each season with a position"
                         if t["positions"] else "detector: not tested (no position in any season)"],
                     "placed_seasons": sum(c["status"] != "none" for c in coverage),
                     "matches_considered": len(res["suspects"])},
        "same_clock_ruled_out": _same_clock(con, res, exclude),
        "uncertainty": _uncertainty(res, top, coverage),
        "next_checks": _next_checks(res, top, coverage, bearing),
        "provenance": {
            "graph": {"file": os.path.basename(db_path), "sha256_16": _sha16(db_path),
                      "stars": stars, "signals": signals},
            "catalogues": f"Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ {EPHEMMATCH_COMMIT[:7]} "
                          "(MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md",
            "method": "DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and "
                      "epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled "
                      "light-spread radius",
            "software": {"phantom": _phantom_version(), "relate": _version("relate-db"),
                         "code_revision": _code_revision()},
        },
    }
    return report


def _fmt_sig(x):
    return "not tested" if x is None else f"{x:g} sigma"


def markdown(rep: dict) -> str:
    """A short, shareable Markdown version of the report."""
    i = rep["interpreted"]
    title = rep["inputs"].get("signal") or (f"KIC {i['kic']}" if i["kic"] else f"RA {i['ra_deg']}, Dec {i['dec_deg']}")
    L = [f"# Phantom evidence report: {title}", "",
         f"**Verdict: {rep['verdict']}.** {rep['why']}", "",
         "## What was asked",
         f"- Period {i['period_days']} d; epoch "
         f"{'not given' if i['epoch_bkjd'] is None else str(i['epoch_bkjd']) + ' BKJD'}; depth "
         f"{'not given' if i['depth_ppm'] is None else str(i['depth_ppm']) + ' ppm'}",
         f"- Target at RA {i['ra_deg']}, Dec {i['dec_deg']}, Kp {i['kepmag']}"
         + (" (in the vetting graph)" if i["target_in_graph"] else
            " (not in the vetting graph; placed from catalogued neighbours)" if rep["coverage"]["placed_seasons"] else
            " (not in the vetting graph, and no catalogued neighbours to place it on the detector)"),
         ""]
    s = rep["suspected_source"]
    L.append("## Suspected source")
    if s is None:
        L.append("None named.")
    else:
        L.append(f"- {s['role'].capitalize()}: **KIC {s['kic']}** ({s['signal']}, {s['src']}, Kp {s['kepmag']:.2f}), "
                 f"{s['sep']:.0f}\" away at position angle {s['position_angle_deg']} deg")
        L.append(f"- Route: {s['route']} ({s['mechanism']})")
        L.append(f"- Timing: period {s['ratio']}, {_fmt_sig(s['psig'])}; epoch {_fmt_sig(s['tsig'])}"
                 + ("" if s["depth_ratio"] is None else f"; its signal is {s['depth_ratio']:g}x deeper"))
        for r in s["column_routes"]:
            L.append(f"  - season {r['season']}: {r['columns_apart']} column(s), {r['rows_apart']} row(s) apart"
                     + (", different readout output" if r["different_output"] else ""))
    L += ["", "## Coverage", "| Season | Position | Module/output | Row, col |", "|---|---|---|---|"]
    for c in rep["coverage"]["seasons"]:
        if c["status"] == "none":
            L.append(f"| {c['season']} | none | - | - |")
        else:
            how = c["status"] + (f" ({c['neighbours_fitted']} neighbours)" if c["status"] == "estimated" else "")
            L.append(f"| {c['season']} | {how} | {c['module']}/{c['output']} | {c['row']}, {c['col']} |")
    L += [""] + [f"- {r}" for r in rep["coverage"]["routes_checked"]]
    sc = rep["same_clock_ruled_out"]
    L += ["", "## Same-period signals checked and ruled out",
          f"{sc['total']} catalogued signal(s) on other stars within {sc['window_sigma']:g} sigma of this period "
          f"({sc['harmonics']}) were not named, for these reasons:" if sc["total"] else
          f"No other catalogued signal lies within {sc['window_sigma']:g} sigma of this period ({sc['harmonics']})."]
    for x in sc["shown"]:
        L.append(f"- {x['signal']} on KIC {x['kic']}, {x['sep']:.0f}\" away: {x['ruled_out_because']}")
    if sc["total"] > len(sc["shown"]):
        L.append(f"- ... and {sc['total'] - len(sc['shown'])} more (see the JSON report)")
    L += ["", "## Uncertainty"] + [f"- {u}" for u in rep["uncertainty"]]
    L += ["", "## Next check before committing follow-up time"] + [f"{n}. {c}" for n, c in enumerate(rep["next_checks"], 1)]
    p = rep["provenance"]
    sw = p["software"]
    L += ["", "## Provenance",
          f"- Graph: `{p['graph']['file']}` sha256 {p['graph']['sha256_16']}..., {p['graph']['stars']:,} stars, "
          f"{p['graph']['signals']:,} signals",
          f"- Catalogues: {p['catalogues']}",
          f"- Method: {p['method']}",
          f"- Software: phantom {sw['phantom']}, relate-db {sw['relate']}, code {sw['code_revision'] or 'unknown'}",
          f"- Reproduce: `{rep['inputs'].get('command', '')}`", ""]
    return "\n".join(L)
