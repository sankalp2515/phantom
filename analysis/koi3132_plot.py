"""Figure: KOI-3132.01's folded light curve vs the eclipsing binary KIC 9541127, scaled. Run after koi3132_lightcurve.py."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

d = np.load("analysis/koi3132_phase.npz")
c, B, T, Te = d["centres"], d["binary"], d["koi"], d["koi_err"]
scale = np.sum(B * T / Te**2) / np.sum(B * B / Te**2)
plt.rcParams.update({"font.size": 11, "axes.edgecolor": "#888", "axes.labelcolor": "#ddd", "xtick.color": "#bbb",
                     "ytick.color": "#bbb", "text.color": "#eee", "font.family": "DejaVu Sans"})
fig, ax = plt.subplots(2, 1, figsize=(9, 6.2), sharex=True, facecolor="#0a0c10")
for a in ax:
    a.set_facecolor("#0a0c10")
    a.axvline(0, color="#333", lw=0.8); a.axvline(0.504 - 1 if False else 0.504, color="#333", lw=0.8)
ax[0].plot(c, B * 100, color="#f3b23a", lw=1.8)
ax[0].set_ylabel("brightness change (%)")
ax[0].set_title("KIC 9541127, an eclipsing binary 132\u2033 away", loc="left", fontsize=12)
ax[1].errorbar(c, T * 1e6, yerr=Te * 1e6, fmt="o", ms=3, color="#cfe3ff", ecolor="#4a5568", lw=0.8, label="KOI-3132.01 (Kepler, 15 quarters)")
ax[1].plot(c, scale * B * 1e6, color="#f3b23a", lw=1.6, label=f"the binary, scaled to {scale*1e6:.0f} ppm of its light")
ax[1].set_ylabel("brightness change (ppm)")
ax[1].set_xlabel("orbital phase of the binary (0 = primary eclipse, 0.5 = secondary)")
ax[1].set_title("KOI-3132.01, still listed as a planet candidate", loc="left", fontsize=12)
ax[1].legend(frameon=False, loc="lower right", fontsize=9.5)
fig.tight_layout()
fig.savefig("docs/koi3132.png", dpi=150, facecolor=fig.get_facecolor())
print("scale", scale)
