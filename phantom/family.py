"""Contamination families and display paths."""
from __future__ import annotations

from .queries import DETECTOR_PATH, FAMILY_SOURCES, PATHWAYS
from .vet import mechanism, params, resolve_target
from . import physics as ph


def family(con, kic: int, limit_sources: int = 100) -> dict:
    """Every signal on other stars that one star's signals could be producing (shallower, same ephemeris, a route between)."""
    star = con.execute("MATCH (s:Star {kic:$kic}) RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec, s.kepmag AS kepmag",
                       {"kic": int(kic)}).fetchall()
    if not star:
        raise KeyError(f"KIC {kic} is not in the graph")
    s0 = star[0]
    target = resolve_target(con, kic)
    sources = con.execute(FAMILY_SOURCES, {"kic": int(kic)}).fetchall()[:limit_sources]
    out, seen = [], set()
    for src in sources:
        # RR Lyrae epochs are distorted by the pipeline, so DR25 matches its echoes on period alone
        epoch = None if any(src["id"].startswith(x) for x in ph.NO_EPOCH_MATCH) else src["epoch"]
        rows = con.execute(PATHWAYS, params(src["period"], epoch, target, con)).fetchall()
        for r in rows:
            if r["depth"] >= src["depth"] or r["signal"] in seen:
                continue
            seen.add(r["signal"])
            sep = ph.sky_sep(s0["ra"], s0["dec"], r["ra"], r["dec"])
            reach = max(ph.prf_reach(s0["kepmag"]), ph.prf_reach(r["kepmag"]))
            out.append({"echo": r["signal"], "kic": r["kic"], "src": r["src"], "from": src["id"],
                        "mechanism": mechanism(sep, reach, r["routes"]), "sep": round(sep, 1),
                        "period": r["period"], "depth": r["depth"]})
    out.sort(key=lambda e: (e["mechanism"], e["sep"]))
    return {"source_kic": int(kic), "kepmag": s0["kepmag"], "sources": [dict(s) for s in sources],
            "echoes": out, "stars": len({e["kic"] for e in out})}


def detector_path(con, kic: int, source: int) -> list[dict]:
    """Per season, the shortest walk along the detector columns between the two stars (if any)."""
    out = []
    for season in range(4):
        rows = con.execute(DETECTOR_PATH, {"kic": int(kic), "source": int(source), "season": season}).fetchall()
        if rows:
            out.append({"season": season, **rows[0]})
    return out
