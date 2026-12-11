"""Figure: TOI-3063.01's TESS dips alternate in depth, as the Gaia binary's eclipses do (docs/toi3063.png)."""
import os, sys, warnings
import numpy as np
warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(HERE, "analysis")); sys.path.insert(0, HERE)
import tess_lightcurves as T  # noqa: E402
import matplotlib  # noqa: E402
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

toi, gaia = T.ephemerides()
t0 = toi["TOI-3063.01"]
P = 2 * t0["period"]
(t, f), used = T.light_curve("463103749")
ph = ((t - t0["epoch"]) / P) % 1.0
half = 0.25 * t0["duration"] / P
mask = (np.abs(((ph + 0.5) % 1) - 0.5) < 2 * half) | (np.abs(((ph - 0.5 + 0.5) % 1) - 0.5) < 2 * half)
fd = T.detrend(t, f, mask)
ok = np.isfinite(fd)
fd = fd / np.nanmedian(fd[ok & ~mask])
fig, axes = plt.subplots(1, 2, figsize=(9, 3.4), sharey=True)
for ax, c, name in [(axes[0], 0.0, "odd dips (binary's primary)"), (axes[1], 0.5, "even dips (binary's secondary)")]:
    x = ((ph - c + 0.5) % 1.0) - 0.5
    sel = ok & (np.abs(x) < 0.06)
    hrs = x[sel] * P * 24
    ax.plot(hrs, 1e3 * (fd[sel] - 1), ".", ms=1, color="0.75", rasterized=True)
    bins = np.linspace(-5.5, 5.5, 45)
    idx = np.digitize(hrs, bins)
    med = [np.median(fd[sel][idx == i]) for i in range(1, len(bins))]
    ax.plot(0.5 * (bins[1:] + bins[:-1]), 1e3 * (np.array(med) - 1), "-", color="#d2451e", lw=2)
    ax.set_title(name, fontsize=10)
    ax.set_xlabel("hours from mid-dip")
    ax.set_ylim(-14, 6)
    ax.axhline(0, color="0.4", lw=0.6)
axes[0].set_ylabel("flux - 1 (ppt)")
fig.suptitle("TOI-3063.01, TESS (%d sectors), folded on the Gaia binary's 3.90 d period: 7.3 vs 5.4 ppt" % len(used), fontsize=10)
fig.tight_layout()
fig.savefig(os.path.join(HERE, "docs", "toi3063.png"), dpi=130)
print("wrote docs/toi3063.png", used)
