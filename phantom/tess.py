"""Phantom for TESS: is this TESS Object of Interest really from its star?

TESS pixels are 21" wide, so light from a neighbouring eclipsing binary often lands in the target's aperture.
This module builds a second single-file Relate store, tess.rl, from two public catalogues and vets any TOI against it:

  (:Star {id, tic, gaia, ra, dec, mag, loc: point})-[:HAS_SIGNAL]->(:Signal {id, src, period, eperiod, epoch,
                                                                             eepoch, depth, duration, disposition})
  src = 'TOI'     ExoFOP-TESS TOI table (every TOI, all dispositions)
  src = 'GaiaEB'  Gaia DR3 eclipsing binaries within 3' of any TOI (primary and secondary eclipse, one Signal each)

One Cypher statement does the work: the point index finds every star within reach, and the same statement keeps
only the signals on those stars whose period and transit time match the input (within the catalogues' own stated
uncertainties). Python then asks the dilution question (could that star, at that brightness, make this dip?) and
words the verdict. Epochs are full BJD (TDB); depths are fractions; periods and durations in days.
"""
from __future__ import annotations

import csv
import math
import os
import time

import relate

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(HERE, "data", "tess")
DEFAULT_DB = os.environ.get("PHANTOM_TESS_DB", os.path.join(HERE, "tess.rl"))

M_PER_ARCSEC = 6378137.0 * math.pi / 180 / 3600   # Relate's WGS-84 point distance, per arcsecond on the sky
RADIUS = 180.0          # arcsec searched around a target (TFOP nearby-EB checks reach ~2.5')
SAME_STAR = 2.5         # arcsec: closer than this is the same star (duplicate TIC entries, Gaia vs TIC positions)
P_SIGMA = T_SIGMA = 5.0
P_FLOOR = 1e-4          # fractional period floor: catalogue period errors are optimistic for blended signals
T_FLOOR = 0.01          # days (~15 min): floor on the combined timing error
MAX_RATIO = 5
G_TO_T = 0.5            # rough Gaia G - TESS T for a solar-type star; only used for the dilution check
GAIA_T0 = 2455197.5     # Gaia DR3 times are BJD - 2455197.5 (TCB)
OPEN = ("PC", "APC", "")

VERDICTS = ("eclipsing binary at this position", "contamination suspected", "same signal as another TOI",
            "conflicting evidence", "insufficient evidence", "no known conflict detected")

SCHEMA = [
    "CREATE INDEX tstar_id IF NOT EXISTS FOR (s:Star) ON (s.id)",
    "CREATE INDEX tsig_id IF NOT EXISTS FOR (g:Signal) ON (g.id)",
    "CREATE INDEX tsig_period IF NOT EXISTS FOR (g:Signal) ON (g.period)",
    "CREATE POINT INDEX tstar_loc IF NOT EXISTS FOR (s:Star) ON (s.loc)",
]
LOAD_STARS = """UNWIND $rows AS r CREATE (:Star {id: r.id, tic: r.tic, gaia: r.gaia, ra: r.ra, dec: r.dec, mag: r.mag,
                                  band: r.band, loc: point({longitude: r.ra, latitude: r.dec})})"""
LOAD_SIGNALS = """UNWIND $rows AS r MATCH (s:Star {id: r.star})
CREATE (s)-[:HAS_SIGNAL]->(:Signal {id: r.id, src: r.src, period: r.period, eperiod: r.eperiod, epoch: r.epoch,
        eepoch: r.eepoch, depth: r.depth, duration: r.duration, disposition: r.disposition, comment: r.comment})"""

# Every signal on every star within reach whose clock matches the input, in one statement.
# Period: integer ratio up to MAX_RATIO, within P_SIGMA of the combined error.
# Transit time: the residual after folding on the shorter period, within T_SIGMA of the error carried forward
# over the elapsed cycles, or inside half the transit duration.
NEIGHBOURS = """
MATCH (p:Star)
WHERE point.distance(p.loc, point({longitude: $ra, latitude: $dec})) < $radius_m
WITH p, point.distance(p.loc, point({longitude: $ra, latitude: $dec})) / $m_per_arcsec AS sep
MATCH (p)-[:HAS_SIGNAL]->(s:Signal)
WHERE s.id <> $exclude
WITH p, sep, s,
     CASE WHEN s.period < $period THEN s.period ELSE $period END AS pshort,
     CASE WHEN s.period < $period THEN $period ELSE s.period END AS plong,
     CASE WHEN s.period < $period THEN s.eperiod ELSE $eperiod END AS eshort,
     CASE WHEN s.period < $period THEN $eperiod ELSE s.eperiod END AS elong
WHERE plong / pshort < $max_ratio + 0.5
WITH p, sep, s, pshort, plong, eshort, elong, round(plong / pshort) AS prat
WITH p, sep, s, pshort, prat, eshort,
     abs(prat * pshort - plong) /
       CASE WHEN sqrt((prat * eshort) ^ 2 + elong ^ 2) > $p_floor * plong
            THEN sqrt((prat * eshort) ^ 2 + elong ^ 2) ELSE $p_floor * plong END AS psig
WHERE psig < $p_sigma
WITH p, sep, s, pshort, prat, psig, eshort, s.epoch - $epoch AS dt
WITH p, sep, s, prat, psig, pshort, eshort, dt, round(dt / pshort) AS cycles
WITH p, sep, s, prat, psig, abs(dt - cycles * pshort) AS resid,
     sqrt(s.eepoch ^ 2 + $eepoch ^ 2 + (abs(cycles) * eshort) ^ 2) AS terr, abs(cycles) AS cycles
WITH p, sep, s, prat, psig, resid, cycles,
     CASE WHEN terr > $t_floor THEN terr ELSE $t_floor END AS terr
WITH p, sep, s, prat, psig, resid, cycles, terr, resid / terr AS tsig
WHERE $epoch IS NULL OR s.epoch IS NULL OR tsig < $t_sigma OR resid < $half_duration
RETURN p.id AS star, p.tic AS tic, p.gaia AS gaia, p.mag AS mag, p.band AS band, p.ra AS ra, p.dec AS dec,
       sep, s.id AS signal, s.src AS src, s.period AS period, s.epoch AS epoch, s.depth AS depth,
       s.disposition AS disposition, s.comment AS comment, prat, psig,
       tsig,
       resid * 24.0 AS resid_h, terr * 24.0 AS terr_h, cycles
ORDER BY sep
"""

TOI = """
MATCH (t:Star)-[:HAS_SIGNAL]->(s:Signal {id: $id})
RETURN t.id AS star, t.tic AS tic, t.ra AS ra, t.dec AS dec, t.mag AS mag, s.period AS period,
       s.eperiod AS eperiod, s.epoch AS epoch, s.eepoch AS eepoch, s.depth AS depth, s.duration AS duration,
       s.disposition AS disposition, s.comment AS comment
"""


# ---------------------------------------------------------------- build

def _f(x):
    try:
        v = float(x)
        return v if math.isfinite(v) else None
    except (TypeError, ValueError):
        return None


def _radec(r):
    ra, de = r["RA"], r["Dec"]
    if ":" in ra:
        h, m, s = map(float, ra.split(":"))
        sign = -1 if de.strip().startswith("-") else 1
        d, m2, s2 = map(float, de.strip().lstrip("+-").split(":"))
        return 15 * (h + m / 60 + s / 3600), sign * (d + m2 / 60 + s2 / 3600)
    return float(ra), float(de)


def read_tois(path):
    stars, sigs = {}, []
    for r in csv.DictReader(open(path, encoding="utf-8")):
        period, epoch = _f(r["Period (days)"]), _f(r["Epoch (BJD)"])
        if not period or period <= 0 or not epoch:
            continue
        ra, de = _radec(r)
        sid = "TIC " + r["TIC ID"]
        stars.setdefault(sid, {"id": sid, "tic": int(r["TIC ID"]), "gaia": None, "ra": ra, "dec": de,
                               "mag": _f(r["TESS Mag"]) or 0.0, "band": "T"})
        sigs.append({"star": sid, "id": "TOI-" + r["TOI"], "src": "TOI", "period": period,
                     "eperiod": max(_f(r["Period (days) err"]) or 0.0, 1e-6 * period),
                     "epoch": epoch, "eepoch": max(_f(r["Epoch (BJD) err"]) or 0.0, 1e-4),
                     "depth": (_f(r["Depth (ppm)"]) or 0.0) / 1e6, "duration": (_f(r["Duration (hours)"]) or 0.0) / 24,
                     "disposition": r["TFOPWG Disposition"] or "", "comment": (r.get("Comments") or "")[:400]})
    return stars, sigs


def read_gaia(path):
    stars, sigs = {}, []
    for r in csv.DictReader(open(path, encoding="utf-8")):
        fr = _f(r["frequency"])
        if not fr or fr <= 0:
            continue
        period = 1.0 / fr
        eperiod = max((_f(r["frequency_error"]) or 0.0) / fr ** 2, 1e-6 * period)
        sid = "Gaia DR3 " + r["source_id"]
        g = _f(r["phot_g_mean_mag"]) or 0.0
        stars[sid] = {"id": sid, "tic": None, "gaia": int(r["source_id"]), "ra": float(r["ra"]),
                      "dec": float(r["dec"]), "mag": g - G_TO_T if g else 0.0, "band": "G-0.5"}
        dur = (_f(r["derived_primary_ecl_duration"]) or 0.0) * period
        if _f(r["derived_primary_ecl_phase"]) is None:
            dmag = _f(r["derived_primary_ecl_depth"])
            sigs.append({"star": sid, "id": sid, "src": "GaiaEB", "period": period, "eperiod": eperiod,
                         "epoch": None, "eepoch": None, "depth": 1 - 10 ** (-0.4 * dmag) if dmag else 0.0,
                         "duration": dur, "disposition": "EB (no eclipse time)", "comment": ""})
            continue
        for tag, ph_col, dep_col in (("", "derived_primary_ecl_phase", "derived_primary_ecl_depth"),
                                     (" sec", "derived_secondary_ecl_phase", "derived_secondary_ecl_depth")):
            phase, dmag = _f(r[ph_col]), _f(r[dep_col])
            if phase is None or not dmag:
                continue
            ephase = _f(r[ph_col + "_error"]) if (ph_col + "_error") in r else None
            sigs.append({"star": sid, "id": sid + tag, "src": "GaiaEB", "period": period, "eperiod": eperiod,
                         "epoch": GAIA_T0 + (_f(r["reference_time"]) or 0.0) + phase * period,
                         "eepoch": max((ephase or 0.005) * period, 1e-3),
                         "depth": 1 - 10 ** (-0.4 * dmag), "duration": dur,
                         "disposition": "EB" if not tag else "EB secondary", "comment": ""})
    return stars, sigs


def build(db_path: str = DEFAULT_DB, raw: str = RAW) -> dict:
    t0 = time.time()
    stars, sigs = read_tois(os.path.join(raw, "toi.csv"))
    gstars, gsigs = read_gaia(os.path.join(raw, "gaia_eb.csv"))
    stars.update(gstars)
    sigs += gsigs
    if os.path.exists(db_path):
        os.remove(db_path)
    con = relate.connect(db_path)
    con.autocommit = False
    for stmt in SCHEMA:
        con.execute(stmt)
    con.commit()
    rows = list(stars.values())
    for i in range(0, len(rows), 5000):
        con.execute(LOAD_STARS, {"rows": rows[i:i + 5000]})
    con.commit()
    for i in range(0, len(sigs), 5000):
        con.execute(LOAD_SIGNALS, {"rows": sigs[i:i + 5000]})
    con.commit()
    con.close()
    return {"stars": len(stars), "signals": len(sigs), "tois": sum(s["src"] == "TOI" for s in sigs),
            "gaia_ebs": len(gstars), "seconds": round(time.time() - t0, 1)}


# ---------------------------------------------------------------- vet

def connect(db: str = DEFAULT_DB):
    if not os.path.exists(db):
        raise KeyError(f"No TESS graph at {db}. It ships in the repository: git clone https://github.com/sankalp2515/phantom, "
                       "then pip install -e . inside it (or set PHANTOM_TESS_DB, or rebuild with phantom tess-build).")
    return relate.connect(db, read_only=True)


def needed_depth(depth: float, target_mag: float, source_mag: float) -> float | None:
    """Eclipse depth the source would need on its own to produce `depth` once its light is mixed with the target's."""
    if not depth or not target_mag or not source_mag:
        return None
    flux_ratio = 10 ** (-0.4 * (target_mag - source_mag))   # target flux / source flux
    return depth * (1.0 + flux_ratio)


def _bjd_now() -> float:
    return time.time() / 86400.0 + 2440587.5


def next_transits(period: float, epoch: float, n: int = 3, after: float | None = None) -> list[float]:
    after = _bjd_now() if after is None else after
    k = math.ceil((after - epoch) / period)
    return [round(epoch + (k + i) * period, 4) for i in range(n)]


def _row(r, depth, tmag):
    same = r["sep"] < SAME_STAR
    need = needed_depth(depth, tmag, r["mag"]) if not same else None
    if same:
        plausible = True
    elif need is None:
        plausible = True
    else:
        # The source must be able to make the dip: needed depth below 100%, and for a Gaia binary not far beyond
        # its own measured eclipse depth (G-band depths differ from TESS-band ones, so allow 1.5x)
        plausible = need < 1.0 and (r["src"] != "GaiaEB" or need <= 1.5 * r["depth"])
    return {"star": r["star"], "tic": r["tic"], "gaia": r["gaia"], "signal": r["signal"], "src": r["src"],
            "sep": round(r["sep"], 1), "mag": round(r["mag"], 2) if r["mag"] else None, "band": r["band"],
            "period": r["period"], "depth": r["depth"], "disposition": r["disposition"],
            "comment": r["comment"], "ratio": int(r["prat"]), "psig": round(r["psig"], 2),
            "tsig": None if r["tsig"] is None else round(r["tsig"], 2),
            "resid_h": None if r["resid_h"] is None else round(r["resid_h"], 2),
            "terr_h": None if r["terr_h"] is None else round(r["terr_h"], 2), "cycles": r["cycles"],
            "same_star": same, "needed_depth": None if need is None else round(need, 4), "plausible": plausible}


def _ratio_words(period, other):
    n = round(max(period, other) / min(period, other))
    if n == 1:
        return "the same period"
    return f"{'half' if period < other else 'twice'} its period" if n == 2 else f"a 1:{n} period ratio"


def _host_needed(res: dict, m: dict) -> float | None:
    """If the dip seen on the neighbour came from the target, how deep would the target's own eclipse be?"""
    return needed_depth(m["depth"], m["mag"], res["tmag"]) if m["depth"] and m["mag"] and res["tmag"] else None


def verdict(res: dict) -> tuple[str, str, str]:
    m = res["matches"]
    timed = [x for x in m if x["tsig"] is not None]
    eb_here = [x for x in timed if x["same_star"] and x["src"] == "GaiaEB"]
    toi_twins = [x for x in timed if x["src"] == "TOI"]
    # A binary in the aperture shows every eclipse: the TOI period equals the binary's, or half of it (the pipeline folds both eclipses together).
    # Other ratios need a period alias somewhere, so they are leads, not suspects.
    gaia_all = [x for x in timed if not x["same_star"] and x["src"] == "GaiaEB" and x["plausible"]]
    gaia = [x for x in gaia_all if x["ratio"] == 1 or (x["ratio"] == 2 and x["period"] > res["period"])]
    alias = [x for x in gaia_all if x not in gaia]
    # A TOI neighbour is a source only when the target cannot host the eclipse itself (needs >100% depth)
    forced = [x for x in toi_twins if not x["same_star"] and x["plausible"] and (_host_needed(res, x) or 0) >= 1.0]
    src = gaia + forced
    leads = [x for x in m if x["tsig"] is None and not x["same_star"] and x["plausible"]]
    if src:
        s = src[0]
        what = "a Gaia DR3 eclipsing binary" if s["src"] == "GaiaEB" else f"{s['signal']} ({s['disposition'] or 'no disposition'})"
        need = f" It would need a {100 * s['needed_depth']:.0f}% eclipse on its own" if s["needed_depth"] else ""
        own = f"; its measured eclipse is {100 * s['depth']:.0f}%" if s["src"] == "GaiaEB" else \
              "; the target could not produce the neighbour's dip itself"
        why = (f"{s['star']}, {what} {s['sep']:.0f}\" away" + (" (inside the same 21\" TESS pixel)" if s["sep"] < 21 else "") +
               f", runs on {_ratio_words(res['period'], s['period'])} ({s['psig']} sigma) and eclipses at this transit "
               f"time ({s['resid_h']} h off, {s['tsig']} sigma over {int(s['cycles'])} cycles).{need}{own}.")
        nxt = (f"Before follow-up, check {s['star']} for the eclipse: ground-based photometry that resolves it from the "
               f"target at the predicted times, or the TESS pixels for a centroid shift toward it.")
        return "contamination suspected", why, nxt
    if alias:
        s = alias[0]
        return ("insufficient evidence",
                f"{s['star']}, a Gaia DR3 eclipsing binary {s['sep']:.0f}\" away, matches this transit time but only at "
                f"{_ratio_words(res['period'], s['period'])} ({s['psig']} sigma). A binary in the aperture would show "
                f"every eclipse, so this needs a period alias in one catalogue to be the same signal.",
                f"Fold the TESS light curve on {s['period']:.5f} d and look for the other eclipses.")
    if eb_here:
        s = eb_here[0]
        return ("eclipsing binary at this position",
                f"Gaia DR3 lists an eclipsing binary at the target's position ({s['sep']:.1f}\") with "
                f"{_ratio_words(res['period'], s['period'])} and matching eclipse times ({s['resid_h']} h off). "
                f"The dip is most likely a stellar eclipse, not a planet.",
                "Check for odd-even depth differences and a secondary eclipse in the TESS light curve.")
    if toi_twins:
        s = toi_twins[0]
        where = "the same star in the catalogue" if s["same_star"] else "a neighbouring star"
        return ("same signal as another TOI",
                f"{s['signal']} on {s['star']}, {s['sep']:.1f}\" away ({where}), has the same period and transit time "
                f"({s['psig']} / {s['tsig']} sigma); TFOPWG disposition there: {s['disposition'] or 'none'}. "
                f"The catalogue does not say which star hosts the eclipse (TFOPWG often keeps the brighter star's entry).",
                f"Treat the two TOIs as one signal. Resolve the host: centroid or ground-based photometry of both "
                f"{res.get('toi') or 'the target'} and {s['star']}.")
    if leads:
        s = leads[0]
        what = "a Gaia DR3 eclipsing binary" if s["src"] == "GaiaEB" else s["signal"]
        return ("insufficient evidence",
                f"{s['star']}, {what} {s['sep']:.0f}\" away, runs on {_ratio_words(res['period'], s['period'])} "
                f"({s['psig']} sigma), but " + ("no transit time was given" if res["epoch"] is None else
                "its catalogue entry has no eclipse time") + ", so the timing cannot be checked.",
                "Check the timing: fold the TESS light curve on the binary's period, or supply the epoch.")
    near = [x for x in timed if not x["same_star"]]
    if near:
        s = near[0]
        return ("conflicting evidence",
                f"{s['signal']} {s['sep']:.0f}\" away shares the clock, but at its brightness it cannot make this dip "
                f"(it would need a {100 * (s['needed_depth'] or 0):.0f}% eclipse).", "")
    return ("no known conflict detected",
            "No TOI or Gaia DR3 eclipsing binary within 3' shares this period and transit time. Phantom only checks "
            "catalogued signals; an uncatalogued binary is still possible.", "")


def vet(con, period: float, epoch: float | None = None, depth: float | None = None, ra: float | None = None,
        dec: float | None = None, tmag: float | None = None, eperiod: float | None = None,
        eepoch: float | None = None, duration: float | None = None, exclude: str = "", own_star: str = "") -> dict:
    if not period or period <= 0 or not math.isfinite(period):
        raise ValueError("period must be finite and greater than zero")
    if ra is None or dec is None:
        raise ValueError("give ra and dec (degrees), or a TOI id")
    p = {"ra": float(ra), "dec": float(dec), "period": float(period), "epoch": epoch,
         "eperiod": eperiod or 1e-5 * period, "eepoch": eepoch or 2e-3,
         "half_duration": (duration or 0.0) / 2, "exclude": exclude, "radius_m": RADIUS * M_PER_ARCSEC,
         "m_per_arcsec": M_PER_ARCSEC, "max_ratio": MAX_RATIO, "p_sigma": P_SIGMA, "t_sigma": T_SIGMA,
         "p_floor": P_FLOOR, "t_floor": T_FLOOR}
    rows = con.execute(NEIGHBOURS, p).fetchall()
    matches = [_row(dict(r), depth, tmag) for r in rows if r["star"] != own_star or r["src"] == "GaiaEB"]
    # Most plausible first: a Gaia binary or a deeper TOI that can make the dip, then the tightest clock match
    matches.sort(key=lambda x: (not x["plausible"], x["same_star"], (x["tsig"] or 0) + x["psig"]))
    res = {"period": period, "epoch": epoch, "depth": depth, "ra": ra, "dec": dec, "tmag": tmag,
           "matches": matches, "checked": {"radius_arcsec": RADIUS, "catalogues": ["ExoFOP TOI", "Gaia DR3 eclipsing binaries"]}}
    res["verdict"], res["why"], res["next_check"] = verdict(res)
    if epoch is not None and res["verdict"] == "contamination suspected":
        res["next_transits_bjd"] = next_transits(period, epoch)
    return res


def vet_toi(con, toi: str) -> dict:
    tid = toi.strip().upper().replace("TOI ", "TOI-")
    tid = tid if tid.startswith("TOI-") else "TOI-" + tid
    if "." not in tid:
        tid += ".01"  # a bare host number means its first planet candidate, as ExoFOP lists it
    rows = con.execute(TOI, {"id": tid}).fetchall()
    if not rows:
        raise KeyError(f"No {tid} in the TESS graph. Give a TOI as listed on ExoFOP, such as 3063.01 or TOI-3063.01 "
                       f"(the graph holds 8,074 TOIs with a period and transit time, as of 10 Dec 2026)")
    t = dict(rows[0])
    res = vet(con, t["period"], t["epoch"], t["depth"] or None, t["ra"], t["dec"], t["mag"], t["eperiod"],
              t["eepoch"], t["duration"], exclude=tid, own_star=t["star"])
    res.update({"toi": tid, "tic": t["tic"], "disposition": t["disposition"], "comment": t["comment"]})
    return res


# ---------------------------------------------------------------- browser snapshot

def export_web(path: str = os.path.join(HERE, "web", "data", "tess.json.gz"), raw: str = RAW) -> dict:
    """The same rows the Python build loads, plus the Cypher and constants, for Relate WASM in the browser.
    The browser runs SCHEMA, LOAD_STARS and LOAD_SIGNALS (batches of 5,000) into its own store, then NEIGHBOURS
    with the params vet() uses. Comments are cut to 200 characters to keep the file small."""
    import gzip
    import json
    stars, sigs = read_tois(os.path.join(raw, "toi.csv"))
    gstars, gsigs = read_gaia(os.path.join(raw, "gaia_eb.csv"))
    stars.update(gstars)
    sigs = [{**s, "comment": (s["comment"] or "")[:200]} for s in sigs + gsigs]
    doc = {"version": 1, "epoch_convention": "BJD_TDB (full)", "depth": "fraction", "period": "days",
           "duration": "days", "mag": "TESS T for TIC stars; Gaia G - 0.5 for Gaia binaries (field band)",
           "schema": SCHEMA, "load_stars": LOAD_STARS, "load_signals": LOAD_SIGNALS, "neighbours": NEIGHBOURS,
           "toi_lookup": TOI,
           "constants": {"RADIUS": RADIUS, "SAME_STAR": SAME_STAR, "P_SIGMA": P_SIGMA, "T_SIGMA": T_SIGMA,
                         "P_FLOOR": P_FLOOR, "T_FLOOR": T_FLOOR, "MAX_RATIO": MAX_RATIO, "G_TO_T": G_TO_T,
                         "M_PER_ARCSEC": M_PER_ARCSEC},
           "stars": list(stars.values()), "signals": sigs}
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8") as f:
        json.dump(doc, f, separators=(",", ":"))
    return {"path": path, "stars": len(stars), "signals": len(sigs), "bytes": os.path.getsize(path)}
