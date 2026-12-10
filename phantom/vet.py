"""Turn graph rows into a ranked list of suspected sources and one verdict.

The graph finds every route light can take to the target star and every signal on those stars
with a matching period and epoch. This module only labels and ranks what the graph returned.
"""
from __future__ import annotations

import csv
import gzip
import math
import os
from dataclasses import dataclass, field

from . import physics as ph
from .locate import M_PER_ARCSEC, estimate
from .queries import PATHWAYS, SIGNAL, TARGET

# Direct-PRF plausibility fit (EphemMatch BestMatch-To-Results.awk)
_GAMMA, _ALPHA, _SIGMA, _STDEV = 0.358153282785417, 6.93385733756478, 4.0, 0.790185331621022

VERDICTS = ("known signal", "contamination suspected", "conflicting evidence",
            "insufficient evidence", "no known conflict detected")


@dataclass
class Suspect:
    kic: int
    signal: str
    src: str
    mechanism: str
    sep: float
    period: float
    ratio: str
    psig: float
    tsig: float | None
    depth: float
    kepmag: float
    direction: str          # "source" = the other star is the likely source; "echo" = ours is
    plausible: bool
    routes: list = field(default_factory=list)

    @property
    def score(self) -> float:
        return self.psig + (self.tsig if self.tsig is not None else ph.T_SIGMA)


def prf_plausible(child_mag, parent_mag, child_depth, parent_depth, sep) -> bool:
    """Can the parent's light, spread over `sep` arcsec, produce the child's dip? (log-space test)."""
    if min(child_depth, parent_depth) <= 0 or child_mag <= 0 or parent_mag <= 0:
        return True
    att = 0.5 * _GAMMA ** 2 / (sep ** 2 + _GAMMA ** 2) + 0.5 * math.exp(-(sep / _ALPHA) ** 2)
    if att <= 0:
        return False
    need = math.log10(10 ** (-0.4 * (child_mag - parent_mag)) / att + 1.0) - _SIGMA * _STDEV
    return math.log10(parent_depth / child_depth) >= need


def mechanism(sep, reach, routes) -> str:
    vias = {r["via"] for r in routes}
    if "sky" in vias and sep < reach:
        return "Direct-PRF"
    cols = [r for r in routes if r["via"] == "column"]
    if any(r["xout"] and abs(r["drow"]) <= ph.ROW_TOL and abs(r["dcol"]) <= ph.COL_TOL for r in cols):
        return "Cross-Talk"
    if cols:
        return "Col-Anomaly"
    if "mirror" in vias:
        return "Reflection"
    return "Direct-PRF"


_MAX_REACH = {}
_TARGETS = {}
TARGETS_CSV = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                           "data", "nasa", "kepler_targets.csv.gz")


def kepler_target(kic: int) -> dict | None:
    """RA/Dec/Kp for any of the 200,038 Kepler DR25 targets (NASA Exoplanet Archive)."""
    if not _TARGETS and os.path.exists(TARGETS_CSV):
        with gzip.open(TARGETS_CSV, "rt", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["ra"] and r["dec"]:
                    _TARGETS[int(r["kepid"])] = (float(r["ra"]), float(r["dec"]), float(r["kepmag"] or 0))
    t = _TARGETS.get(kic)
    return None if t is None else {"ra": t[0], "dec": t[1], "kepmag": t[2]}


def max_reach(con) -> float:
    """Light-spread reach of the brightest catalogued star (the widest sky search ever needed)."""
    if "v" not in _MAX_REACH:
        m = con.execute("MATCH (s:Star) WHERE s.kepmag > 0 RETURN min(s.kepmag) AS m").fetchall()[0]["m"]
        _MAX_REACH["v"] = ph.prf_reach(m)
    return _MAX_REACH["v"]


def params(period, epoch, target=None, con=None):
    p = {"period": float(period), "epoch": None if epoch is None else float(epoch),
         "max_ratio": ph.MAX_RATIO, "pf1": ph.PF1, "pf2": ph.PF2, "tf1": ph.TF1, "tf2": ph.TF2,
         "p_sigma": ph.P_SIGMA, "t_sigma": ph.T_SIGMA, "no_epoch": sorted(ph.NO_EPOCH_MATCH)}
    if target is not None:
        reach_t = ph.prf_reach(target["kepmag"])
        p.update({"kic": int(target.get("kic") or -1), "ra": target["ra"], "dec": target["dec"],
                  "reach_t": reach_t, "max_reach_m": max(reach_t, max_reach(con)) * M_PER_ARCSEC,
                  "m_per_arcsec": M_PER_ARCSEC,
                  # mirrored through the field centre; clamped so a far-off target still yields a valid point
                  "mra": min(max((2 * ph.RA_CENT_DEG - target["ra"]) % 360.0, 0.1), 359.9),
                  "mdec": min(max(2 * ph.DEC_CENT - target["dec"], -89.9), 89.9),
                  "refl_deg": 2 * ph.REFL_TOL / 3600.0,
                  "positions": [q for q in target["positions"] if q.get("key")]})
    return p


def resolve_target(con, kic: int | None = None, ra: float | None = None, dec: float | None = None,
                   kepmag: float | None = None, as_uncatalogued: bool = False) -> dict:
    """A catalogued star from the graph, or any other position with detector coordinates estimated from neighbours.
    as_uncatalogued=True ignores the star's own graph entry (used to test the estimator honestly)."""
    if kic is not None and not as_uncatalogued:
        rows = con.execute(TARGET, {"kic": int(kic)}).fetchall()
        if rows:
            t = dict(rows[0])
            t["positions"] = [q for q in t["positions"] if q.get("key")]
            t["catalogued"] = True
            return t
    if (ra is None or dec is None) and kic is not None:
        hit = kepler_target(int(kic))
        if hit:
            ra, dec, kepmag = hit["ra"], hit["dec"], kepmag or hit["kepmag"]
    if ra is None or dec is None:
        raise KeyError(f"KIC {kic} has no catalogued signal in this graph; give --ra, --dec and --kepmag "
                       "so Phantom can place it on the detector")
    est = estimate(con, ra, dec, exclude=int(kic or -1))
    pos = [{**q, "key": f"{q['module']}-{q['col']}"} for q in est["seasons"]]
    return {"kic": kic, "ra": ra, "dec": dec, "kepmag": kepmag if kepmag else 0.0, "own": [],
            "positions": pos, "catalogued": False, "neighbours": est["neighbours"],
            "in_field": bool(pos)}


def suspects(con, target: dict, period: float, epoch: float | None, depth: float | None,
             exclude: str | None = None) -> list[Suspect]:
    t = target
    rows = con.execute(PATHWAYS, params(period, epoch, t, con)).fetchall()
    out = []
    for r in rows:
        if r["signal"] == exclude:
            continue
        sep = ph.sky_sep(t["ra"], t["dec"], r["ra"], r["dec"])
        reach = max(ph.prf_reach(t["kepmag"]), ph.prf_reach(r["kepmag"]))
        mech = mechanism(sep, reach, r["routes"])
        if depth is None:
            direction = "unknown"
        else:
            direction = "source" if r["depth"] >= depth else "echo"
        if mech == "Direct-PRF" and depth is not None:
            child_mag, parent_mag = (t["kepmag"], r["kepmag"]) if direction == "source" else (r["kepmag"], t["kepmag"])
            cd, pd = (depth, r["depth"]) if direction == "source" else (r["depth"], depth)
            plausible = prf_plausible(child_mag, parent_mag, cd, pd, sep)
        elif depth is not None:
            # Column bleed, cross-talk and ghosts attenuate light by orders of magnitude:
            # DR25 treats a source less than 100x deeper as an unlikely parent.
            ratio = r["depth"] / depth if direction == "source" else depth / r["depth"]
            plausible = not (0.01 < ratio < 100)
        else:
            plausible = True
        p1, p2 = sorted((period, r["period"]))
        n = round(p2 / p1)
        ratio = f"1:{n}" if period <= r["period"] else f"{n}:1"
        out.append(Suspect(kic=r["kic"], signal=r["signal"], src=r["src"], mechanism=mech, sep=round(sep, 1),
                           period=r["period"], ratio=ratio, psig=round(r["psig"], 3),
                           tsig=None if r["tsig"] is None else round(r["tsig"], 3), depth=r["depth"],
                           kepmag=r["kepmag"], direction=direction, plausible=plausible, routes=r["routes"]))
    # Rank like DR25: physically plausible first, then the deepest matching signal (the likeliest parent),
    # then the tightest period + epoch match
    out.sort(key=lambda s: (not s.plausible, s.direction == "echo", -s.depth, s.score))
    return out


def own_epoch_sigma(own: dict, period: float, epoch) -> float | None:
    """DR25 epoch residual (sigma) between the input and a signal already catalogued on the same star.
    None when either epoch is missing."""
    if epoch is None or own.get("epoch") is None:
        return None
    pshort = min(period, own["period"])
    dt = own["epoch"] - epoch
    return abs(dt - round(dt / pshort) * pshort) / (math.sqrt(2.0) * ph.TF1 * pshort ** ph.TF2)


def verdict(target: dict, sus: list[Suspect], period: float, epoch, own_exclude=None) -> tuple[str, str]:
    own = [s for s in target["own"] if s["id"] != own_exclude and s["period"]
           and round(s["period"] / period) == 1 and abs(s["period"] / period - 1) < 1e-3]
    known = f" (KIC {target['kic']} already lists {own[0]['id']} at this period.)" if own else ""
    # "known signal" needs the transit time to match too; a period alone is only a lead
    own_t = [(s, own_epoch_sigma(s, period, epoch)) for s in own]
    same_event = [s for s, t in own_t if t is not None and t < ph.T_SIGMA]
    shifted = [(s, t) for s, t in own_t if t is not None and t >= ph.T_SIGMA]
    src = [s for s in sus if s.direction in ("source", "unknown") and s.plausible]
    if src:
        s = src[0]
        if epoch is None:
            return ("insufficient evidence",
                    f"Period matches {s.signal} on KIC {s.kic} via {s.mechanism}; "
                    f"an epoch is needed to confirm or rule it out.{known}")
        return ("contamination suspected",
                f"Matches {s.signal} on KIC {s.kic} ({s.ratio} period, {s.psig} / {s.tsig} sigma) "
                f"through {s.mechanism}, {s.sep:.0f}\" away.{known}")
    if not target["positions"]:
        return ("insufficient evidence",
                "No detector positions are available for this target. The catalogue screen cannot rule out "
                "detector-mediated contamination.")
    if same_event:
        return "known signal", f"No contaminating source found; KIC {target['kic']} already lists {same_event[0]['id']} at this period and transit time."
    if own and epoch is None:
        return ("insufficient evidence",
                f"Period matches {own[0]['id']}, already catalogued on KIC {target['kic']}; an epoch is needed to tell "
                "whether this is the same event.")
    note = ""
    if shifted:
        s0, t0 = shifted[0]
        note = (f" KIC {target['kic']} lists {s0['id']} at this period, but the transit times differ by {t0:.1f} sigma "
                f"(DR25 limit 5), so this is not that event.")
    if sus:
        s = sus[0]
        if s.direction == "echo":
            return ("no known conflict detected",
                    f"This signal is deeper than its matches; it is the likely source of {len(sus)} echo(es), e.g. {s.signal}.{note}")
        return ("conflicting evidence",
                f"Matches {s.signal} on KIC {s.kic} via {s.mechanism}, but the depths make that source physically unlikely.{note}")
    if epoch is None:
        return ("no known conflict detected",
                "No catalogued signal on any star that can reach this one shares its period (period-only check; "
                "add an epoch to make it stricter).")
    return "no known conflict detected", "No signal on any star that can reach this one matches its period and epoch." + note


def validate(period, epoch=None, depth=None, ra=None, dec=None, kepmag=None):
    """Shared input checks for the CLI, MCP and browser. Raises ValueError before touching the graph."""
    if not isinstance(period, (int, float)) or not math.isfinite(period) or period <= 0:
        raise ValueError("period must be finite and greater than zero")
    if depth is not None and (not math.isfinite(depth) or depth <= 0):
        raise ValueError("depth must be finite and greater than zero")
    if epoch is not None and not math.isfinite(epoch):
        raise ValueError("epoch must be finite")
    if (ra is None) != (dec is None):
        raise ValueError("give both ra and dec, or neither")
    if ra is not None and (not math.isfinite(ra) or not 0 <= ra < 360):
        raise ValueError("ra must be in degrees, 0 to 360")
    if dec is not None and (not math.isfinite(dec) or not -90 <= dec <= 90):
        raise ValueError("dec must be in degrees, -90 to 90")
    if kepmag is not None and (not math.isfinite(kepmag) or not -2 < kepmag < 30):
        raise ValueError("kepmag must be a Kepler magnitude")


def vet(con, kic: int | None, period: float, epoch: float | None = None, depth: float | None = None,
        exclude: str | None = None, ra: float | None = None, dec: float | None = None,
        kepmag: float | None = None, as_uncatalogued: bool = False) -> dict:
    validate(period, epoch, depth, ra, dec, kepmag)
    target = resolve_target(con, kic, ra, dec, kepmag, as_uncatalogued)
    sus = suspects(con, target, period, epoch, depth, exclude)
    v, why = verdict(target, sus, period, epoch, exclude)
    return {"kic": kic, "period": period, "epoch": epoch, "depth": depth,
            "target": {k: target.get(k) for k in ("ra", "dec", "kepmag", "catalogued", "positions")},
            "checked": {"seasons": sorted(q["season"] for q in target["positions"]),
                        "positions": "catalogued" if target.get("catalogued") else "estimated from neighbours",
                        "routes": ["sky", "reflection"] + (["detector column"] if target["positions"] else [])},
            "verdict": v, "why": why, "suspects": [s.__dict__ for s in sus]}


def vet_signal(con, signal_id: str) -> dict:
    rows = con.execute(SIGNAL, {"id": signal_id}).fetchall()
    if not rows:
        raise KeyError(f"No signal {signal_id}")
    r = rows[0]
    res = vet(con, r["kic"], r["period"], r["epoch"], r["depth"], exclude=signal_id)
    res["signal"] = signal_id
    return res
