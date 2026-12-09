"""Control for koi3132_lightcurve.py: unrelated stars folded on the binary's period must not fit the binary's shape.
Run: python analysis/koi3132_control.py [cache_dir]"""
import json
import sys
import warnings

import numpy as np

sys.argv = sys.argv[:2]
warnings.filterwarnings("ignore")
import importlib.util
spec = importlib.util.spec_from_file_location("lcmod", "analysis/koi3132_lightcurve.py")
src = open("analysis/koi3132_lightcurve.py", encoding="utf-8").read().split("out = {")[0]   # helpers only
ns = {}
exec(compile(src, "lcmod", "exec"), ns)
folded, P, HALF = ns["folded"], ns["P"], ns["HALF"]
NB = 100
edges = np.linspace(-0.5, 0.5, NB + 1)


def binned(ph, f):
    idx = np.digitize(ph, edges) - 1
    m = np.array([np.nanmean(f[idx == i]) for i in range(NB)])
    e = np.array([np.nanstd(f[idx == i]) / np.sqrt(np.sum(idx == i)) for i in range(NB)])
    return m - np.nanmedian(m), e


B, _ = binned(*folded(9541127))
out = {}
# Same field, similar brightness, not reachable from the binary by any route Phantom knows of
for kic in (10797460, 11446443, 6922244):
    T, Te = binned(*folded(kic))
    w = 1 / Te**2
    scale = float(np.sum(w * B * T) / np.sum(w * B * B))
    err = float(1 / np.sqrt(np.sum(w * B * B)))
    out[kic] = {"binary_scale_ppm": round(scale * 1e6, 1), "err_ppm": round(err * 1e6, 1),
                "significance_sigma": round(scale / err, 1)}
T, Te = binned(*folded(9541295))
w = 1 / Te**2
s = float(np.sum(w * B * T) / np.sum(w * B * B)); e = float(1 / np.sqrt(np.sum(w * B * B)))
out["KOI-3132.01 (9541295)"] = {"binary_scale_ppm": round(s * 1e6, 1), "err_ppm": round(e * 1e6, 1),
                                 "significance_sigma": round(s / e, 1)}
print(json.dumps(out, indent=1))
