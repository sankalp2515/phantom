"""KOI-3132.01: does the 'planet' carry the eclipsing binary's fingerprint?

If KOI-3132.01's dip is light from the eclipsing binary KIC 9541127 (132" away), its folded light curve should
show the binary's secondary eclipse too: at the binary's secondary phase, with the binary's secondary/primary
depth ratio. A planet would show no secondary eclipse of that size.

Data: Kepler PDCSAP long-cadence light curves (MAST), downloaded with lightkurve.
Run: python analysis/koi3132_lightcurve.py [cache_dir]
"""
import json
import sys
import warnings

import lightkurve as lk
import numpy as np

warnings.filterwarnings("ignore")
CACHE = sys.argv[1] if len(sys.argv) > 1 else None
# Binary ephemeris from the Villanova Kepler EB catalogue (via EphemMatch KEBInput.txt), converted to BKJD
P = 0.53665120
T_PRI = 54953.974940 - 54900.0 + 67.0         # BJD-2400000 -> BKJD
T_SEC = 54954.245359 - 54900.0 + 67.0
PHASE_SEC = ((T_SEC - T_PRI) / P) % 1.0
HALF = 0.5 * 2.12 / 24 / P                     # half the binary's primary eclipse width, in phase


def folded(kic):
    lcs = lk.search_lightcurve(f"KIC {kic}", mission="Kepler", author="Kepler", cadence="long").download_all(
        download_dir=CACHE, flux_column="pdcsap_flux")
    lc = lcs.stitch().remove_nans()
    phase = ((lc.time.value - T_PRI) / P + 0.5) % 1.0 - 0.5          # primary at 0
    in_ecl = (np.abs(phase) < HALF * 1.6) | (np.abs(((phase - PHASE_SEC + 0.5) % 1.0) - 0.5) < HALF * 1.6)
    flat = lc.flatten(window_length=145, mask=in_ecl)                 # ~3 days: keeps 2 h eclipses intact
    f = flat.flux.value
    return phase, f / np.nanmedian(f[~in_ecl])


def depth_at(phase, f, centre, half):
    d = np.abs(((phase - centre + 0.5) % 1.0) - 0.5)
    inside = d < half * 0.5                                           # core of the eclipse
    base = (d > half * 2.5) & (d < half * 6)                          # local baseline either side
    dep = np.nanmedian(f[base]) - np.nanmean(f[inside])
    err = np.nanstd(f[inside]) / np.sqrt(inside.sum())
    return float(dep), float(err), int(inside.sum())


out = {"period_days": P, "secondary_phase": round(PHASE_SEC, 4)}
for name, kic in (("binary KIC 9541127", 9541127), ("KOI-3132.01 (KIC 9541295)", 9541295)):
    ph, f = folded(kic)
    p = depth_at(ph, f, 0.0, HALF)
    s = depth_at(ph, f, PHASE_SEC, HALF)
    odd = depth_at(ph, f, 0.25, HALF)                                 # a phase with no eclipse: a control
    out[name] = {"primary_ppm": round(p[0] * 1e6, 1), "primary_err_ppm": round(p[1] * 1e6, 1),
                 "secondary_ppm": round(s[0] * 1e6, 1), "secondary_err_ppm": round(s[1] * 1e6, 1),
                 "control_phase_0.25_ppm": round(odd[0] * 1e6, 1), "control_err_ppm": round(odd[1] * 1e6, 1),
                 "secondary_over_primary": round(s[0] / p[0], 3), "points_in_primary": p[2]}
print(json.dumps(out, indent=1))


# ---- Whole-orbit test: is KOI-3132.01's folded light curve a scaled copy of the binary's? ----
NB = 100
edges = np.linspace(-0.5, 0.5, NB + 1)


def binned(ph, f):
    idx = np.digitize(ph, edges) - 1
    m = np.array([np.nanmean(f[idx == i]) for i in range(NB)])
    e = np.array([np.nanstd(f[idx == i]) / np.sqrt(np.sum(idx == i)) for i in range(NB)])
    return m - np.nanmedian(m), e


phb, fb = folded(9541127)
pht, ft = folded(9541295)
B, _ = binned(phb, fb)
T, Te = binned(pht, ft)
centres = 0.5 * (edges[1:] + edges[:-1])


def fit(cols):
    A = np.column_stack(cols + [np.ones(NB)]) / Te[:, None]
    coef, *_ = np.linalg.lstsq(A, T / Te, rcond=None)
    chi2 = float(np.sum((A @ coef - T / Te) ** 2))
    return coef, chi2


box = -(np.abs(centres) < HALF).astype(float)                         # a planet: one dip, flat elsewhere
c_b, chi_b = fit([B])
c_p, chi_p = fit([box])
c_0, chi_0 = fit([])
outside = np.abs(centres) > 1.5 * HALF                                # everything except the primary dip
r_out = float(np.corrcoef(B[outside], T[outside])[0, 1])
res = {"bins": NB,
       "chi2_flat": round(chi_0, 1), "chi2_planet_box": round(chi_p, 1), "chi2_scaled_binary": round(chi_b, 1),
       "binary_scale_factor": float(c_b[0]),
       "implied_dilution_ppm_of_binary_light": round(float(c_b[0]) * 1e6, 1),
       "correlation_outside_primary": round(r_out, 3)}
print(json.dumps(res, indent=1))
np.savez("analysis/koi3132_phase.npz", centres=centres, binary=B, koi=T, koi_err=Te)
