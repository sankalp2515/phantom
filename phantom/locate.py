"""Where on the Kepler detector would a star land, if it is not one of the catalogued stars?

Kepler's focal plane is locally linear: within a few arcminutes, row and column are an affine function
of sky offset. We find the target's catalogued neighbours through the graph's geospatial index, take the
neighbours imaged on the same module and output in each season, and fit row/col = a*dx + b*dy + c.
Leave-one-out accuracy is reported by `python -m phantom.locate`.
"""
from __future__ import annotations

import math
import random
import sys
from collections import Counter, defaultdict

M_PER_ARCSEC = 6378140.0 / 206264.806  # Relate's WGS-84 point.distance uses this sphere radius

NEIGHBOURS = """
MATCH (p:Star)
WHERE point.distance(p.loc, point({longitude: $ra, latitude: $dec})) < $radius_m AND p.kic <> $exclude
MATCH (p)-[i:IMAGED_ON]->(:Column)
RETURN p.kic AS kic, p.ra AS ra, p.dec AS dec, i.season AS season, i.channel AS channel,
       i.output AS output, i.row AS row, i.col AS col, i.module AS module
"""


def _solve3(A, b):
    """Solve a 3x3 system by Cramer's rule; None if singular."""
    def det(m):
        return (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
                - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
                + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))
    d = det(A)
    if abs(d) < 1e-9:
        return None
    out = []
    for k in range(3):
        m = [row[:] for row in A]
        for r in range(3):
            m[r][k] = b[r]
        out.append(det(m) / d)
    return out


def _fit(pts, x, y):
    """Least-squares affine fit v = a*x + b*y + c over (x, y, v) points; evaluate at (x, y)."""
    sxx = sum(p[0] * p[0] for p in pts); sxy = sum(p[0] * p[1] for p in pts); syy = sum(p[1] * p[1] for p in pts)
    sx = sum(p[0] for p in pts); sy = sum(p[1] for p in pts); n = len(pts)
    A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]]
    b = [sum(p[0] * p[2] for p in pts), sum(p[1] * p[2] for p in pts), sum(p[2] for p in pts)]
    sol = _solve3(A, b)
    if sol is None:
        return None
    return sol[0] * x + sol[1] * y + sol[2]


def estimate(con, ra: float, dec: float, exclude: int = -1) -> dict:
    """Estimated seasonal positions: [{season, module, output, channel, row, col, n, spread}]."""
    for radius in (300, 600, 1200):
        rows = con.execute(NEIGHBOURS, {"ra": ra, "dec": dec, "radius_m": radius * M_PER_ARCSEC,
                                        "exclude": exclude}).fetchall()
        if len({r["kic"] for r in rows}) >= 4:
            break
    by_season = defaultdict(list)
    for r in rows:
        by_season[r["season"]].append(r)
    cosd = math.cos(math.radians(dec))
    out = []
    for season, rs in sorted(by_season.items()):
        # the target sits on whichever module/output its nearest neighbours sit on
        rs.sort(key=lambda r: ((r["ra"] - ra) * cosd) ** 2 + (r["dec"] - dec) ** 2)
        mo = Counter((r["module"], r["output"], r["channel"]) for r in rs[:5]).most_common(1)[0][0]
        same = [r for r in rs if (r["module"], r["output"], r["channel"]) == mo]
        if len(same) < 3:
            continue
        pts_r = [((r["ra"] - ra) * cosd * 3600, (r["dec"] - dec) * 3600, r["row"]) for r in same]
        pts_c = [((r["ra"] - ra) * cosd * 3600, (r["dec"] - dec) * 3600, r["col"]) for r in same]
        row, col = _fit(pts_r, 0.0, 0.0), _fit(pts_c, 0.0, 0.0)
        if row is None or col is None:
            continue
        out.append({"season": season, "module": mo[0], "output": mo[1], "channel": mo[2],
                    "row": int(round(row)), "col": int(round(col)), "n": len(same), "estimated": True})
    return {"seasons": out, "neighbours": len({r["kic"] for r in rows})}


def leave_one_out(con, n=500, seed=7):
    stars = con.execute("MATCH (s:Star)-[i:IMAGED_ON]->() RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec, "
                        "collect({season: i.season, module: i.module, output: i.output, row: i.row, col: i.col}) AS pos").fetchall()
    random.Random(seed).shuffle(stars)
    errs, wrong_out, missing = [], 0, 0
    for s in stars[:n]:
        est = {e["season"]: e for e in estimate(con, s["ra"], s["dec"], exclude=s["kic"])["seasons"]}
        for p in s["pos"]:
            e = est.get(p["season"])
            if e is None:
                missing += 1
            elif (e["module"], e["output"]) != (p["module"], p["output"]):
                wrong_out += 1
            else:
                errs.append(max(abs(e["row"] - p["row"]), abs(e["col"] - p["col"])))
    errs.sort()
    tot = len(errs) + wrong_out + missing
    return {"positions": tot, "median_px": errs[len(errs) // 2], "p95_px": errs[int(len(errs) * 0.95)],
            "within_2px_pct": round(100 * sum(e <= 2 for e in errs) / tot, 1),
            "wrong_output_pct": round(100 * wrong_out / tot, 1), "missing_pct": round(100 * missing / tot, 1)}


if __name__ == "__main__":
    import relate
    db = sys.argv[1] if len(sys.argv) > 1 else "phantom.rl"
    print(leave_one_out(relate.connect(db, read_only=True)))
