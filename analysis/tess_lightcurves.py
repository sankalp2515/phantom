"""Do the TESS light curves of Phantom's flagged TOIs carry the Gaia binary's fingerprint?

Phantom flags a TOI when a Gaia DR3 eclipsing binary closer than one TESS pixel-width runs on its clock. That match uses
catalogues only. This script tests it against the TESS photometry itself, with predictions fixed in advance by Gaia:

* An eclipsing binary has a secondary eclipse at a phase Gaia measured. If the TOI's dip is the binary's light,
  the TOI's light curve must also dip at that phase, by the TOI depth times Gaia's secondary/primary depth ratio.
  A planet makes no such dip (a planet's own secondary eclipse is far below these depths).
* When the binary's period is twice the TOI period (TOI-3063.01, TOI-3142.01), the TOI's "transits" are the
  binary's primary and secondary eclipses taken together, so alternate dips must differ in depth by Gaia's ratio.
  A planet's dips are all the same depth.

Folding uses the TOI's own TESS ephemeris; only the secondary's phase offset (secondary minus primary) comes from
Gaia. Each depth is the mean drop in the central half of the eclipse window against the out-of-eclipse level.
Points more than 5 robust sigma from the out-of-eclipse level are
clipped first (above the level only, inside eclipse windows). Its uncertainty is measured empirically: the same window placed at 200 random phases away from both eclipses.
This includes red noise and detrending residuals. That spread gives a false-alarm level.

Run:  python analysis/tess_lightcurves.py      (needs the analysis extra: pip install -e ".[analysis]")
Writes eval/tess_lightcurves.json. Light curves: TESS QLP and TESS-SPOC FFI products from MAST, via lightkurve.
"""
from __future__ import annotations

import json
import os
import sys
import warnings

import numpy as np

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from phantom import tess  # noqa: E402

CASES = {  # TOI: (Gaia DR3 id of the binary Phantom names, period ratio binary/TOI)
    "TOI-3063.01": ("5258610764422238208", 2),
    "TOI-3143.01": ("5853391820057551616", 1),
    "TOI-3258.01": ("5190786869949701248", 1),
    "TOI-4870.01": ("5409588485596696832", 1),
    "TOI-4876.01": ("5352014650847002368", 1),
    "TOI-5008.01": ("5958084289208324992", 1),
    "TOI-3142.01": ("5854299913520272000", 2),  # the binary is the target itself
}
CACHE = os.path.join(HERE, "data", "tess", ".lc_cache")
RNG = np.random.default_rng(20261211)


def ephemerides():
    _, tsigs = tess.read_tois(os.path.join(tess.RAW, "toi.csv"))
    _, gsigs = tess.read_gaia(os.path.join(tess.RAW, "gaia_eb.csv"))
    toi = {s["id"]: s for s in tsigs}
    gaia = {s["id"]: s for s in gsigs}
    return toi, gaia


def light_curve(tic: str):
    import lightkurve as lk
    res = lk.search_lightcurve(f"TIC {tic}", mission="TESS", author=["QLP", "TESS-SPOC"])
    if len(res) == 0:
        return None, []
    lcs = res.download_all(download_dir=CACHE)
    t, f, used = [], [], []
    for lc in lcs:
        lc = lc.remove_nans()
        if len(lc) < 100:
            continue
        lc = lc.normalize()
        t.append(lc.time.value + 2457000.0)  # BTJD -> BJD_TDB
        f.append(np.asarray(lc.flux.value, float))
        used.append(f"{lc.meta.get('AUTHOR', '?')} s{lc.meta.get('SECTOR', '?')}")
    if not t:
        return None, []
    return (np.concatenate(t), np.concatenate(f)), used


def detrend(t, f, mask, window=0.75):
    """Divide out a running median (window in days) computed from out-of-eclipse points only."""
    out = np.empty_like(f)
    keep = ~mask
    tk, fk = t[keep], f[keep]
    order = np.argsort(tk)
    tk, fk = tk[order], fk[order]
    for i, ti in enumerate(t):
        lo, hi = np.searchsorted(tk, ti - window / 2), np.searchsorted(tk, ti + window / 2)
        out[i] = f[i] / np.median(fk[lo:hi]) if hi - lo > 10 else np.nan
    return out


def window_depth(phase, f, centre, half):
    d = np.abs(((phase - centre + 0.5) % 1.0) - 0.5)
    inside = d < half
    return (1.0 - np.nanmean(f[inside])) if inside.sum() >= 5 else np.nan, int(inside.sum())


def analyse(toi_id, toi, gaia):
    gid, ratio = CASES[toi_id]
    t0 = toi[toi_id]
    pri, sec = gaia[f"Gaia DR3 {gid}"], gaia[f"Gaia DR3 {gid} sec"]
    period = t0["period"] * ratio                      # fold on the binary's period, TOI's own clock
    dphi = ((sec["epoch"] - pri["epoch"]) / pri["period"]) % 1.0   # Gaia: secondary phase after primary
    dur = t0["duration"] or pri["duration"]
    half = 0.25 * dur / period                          # central half of the eclipse, in phase
    data, used = light_curve(t0["star"].replace("TIC ", ""))
    if data is None:
        return {"toi": toi_id, "error": "no QLP or TESS-SPOC light curve on MAST"}
    t, f = data
    phase = ((t - t0["epoch"]) / period) % 1.0
    ecl = lambda c: np.abs(((phase - c + 0.5) % 1.0) - 0.5) < 2 * half   # noqa: E731  full eclipse + margin
    mask = ecl(0.0) | ecl(dphi)
    if ratio == 2:
        mask |= ecl(0.5)
    fd = detrend(t, f, mask)
    ok = np.isfinite(fd)
    # Clip outliers (scattered light, momentum dumps) at 5 robust sigma of the out-of-eclipse scatter, both ways,
    # outside the eclipse windows only and below the expected dips inside them, so no eclipse is clipped away.
    resid = fd - np.nanmedian(fd[ok & ~mask])
    mad = 1.4826 * np.nanmedian(np.abs(resid[ok & ~mask]))
    ok &= np.where(mask, resid < 5 * mad, np.abs(resid) < 5 * mad)
    phase, fd = phase[ok], fd[ok]
    base = np.nanmedian(fd[~mask[ok]])
    fd = fd / base

    depth_pri, n_pri = window_depth(phase, fd, 0.0, half)
    depth_sec, n_sec = window_depth(phase, fd, dphi, half)
    # Empirical noise: the same window at random phases clear of every eclipse window.
    excl = [0.0, dphi] + ([0.5] if ratio == 2 else [])
    ctrl = []
    while len(ctrl) < 200:
        c = RNG.random()
        if all(abs(((c - e + 0.5) % 1.0) - 0.5) > 4 * half for e in excl):
            d, n = window_depth(phase, fd, c, half)
            if np.isfinite(d):
                ctrl.append(d)
    ctrl = np.array(ctrl)
    sigma = float(np.std(ctrl))
    gaia_ratio = sec["depth"] / pri["depth"]
    out = {
        "toi": toi_id, "tic": t0["star"], "gaia": gid, "period_ratio": ratio, "light_curves": used,
        "n_points": int(ok.sum()), "fold_period_d": period, "secondary_phase_gaia": round(dphi, 4),
        "gaia_secondary_over_primary": round(gaia_ratio, 3),
        "depth_primary_ppm": round(1e6 * depth_pri), "depth_secondary_ppm": round(1e6 * depth_sec),
        "noise_ppm": round(1e6 * sigma),
        "secondary_snr": round(depth_sec / sigma, 1),
        "false_alarm_fraction": round(float(np.mean(ctrl >= depth_sec)), 3),
        "n_in_primary": n_pri, "n_in_secondary": n_sec,
    }
    if ratio == 1:
        pred = depth_pri * gaia_ratio
        out["predicted_secondary_ppm"] = round(1e6 * pred)
        out["predicted_snr"] = round(pred / sigma, 1)
    else:
        # alternate dips: measured secondary/primary vs Gaia's ratio; a planet gives 1
        out["measured_secondary_over_primary"] = round(depth_sec / depth_pri, 3) if depth_pri > 0 else None
        out["ratio_error"] = round(float(np.hypot(sigma / depth_pri, depth_sec * sigma / depth_pri ** 2)), 3)
    return out


def main():
    os.makedirs(CACHE, exist_ok=True)
    toi, gaia = ephemerides()
    rows = []
    for k in CASES:
        try:
            r = analyse(k, toi, gaia)
        except Exception as e:  # network or product problems are reported, not hidden
            r = {"toi": k, "error": f"{type(e).__name__}: {e}"}
        rows.append(r)
        print(json.dumps(r))
    with open(os.path.join(HERE, "eval", "tess_lightcurves.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump({"method": __doc__.strip().split("\n\n")[1], "results": rows}, fh, indent=1)


if __name__ == "__main__":
    main()
