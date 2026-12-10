// KOI-3132.01's Kepler light curve, folded on the eclipsing binary's period (100 bins, 15 quarters),
// with the binary's own light curve scaled on top. Drawn from analysis/koi3132_phase.npz.
import { reduced, css, fit, near } from "./site.js";

let DATA;
const load = () => (DATA ||= fetch("data/koi3132.json").then((r) => r.json()));

// opts: { axes: bool, bars: bool, show: {koi, binary, planet} }
export function mountCurve(cv, opts = {}) {
  const o = { axes: true, bars: true, show: { koi: true, binary: true, planet: false }, ...opts };
  let d, t = reduced ? 2 : 0, raf = 0, started = false;

  function draw() {
    const { g, w, h } = fit(cv);
    const pad = o.axes ? { l: 52, r: 12, t: 14, b: 34 } : { l: 2, r: 2, t: 8, b: 8 };
    const n = d.phase.length;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, d.koi_ppm[i] - d.koi_err_ppm[i]); hi = Math.max(hi, d.koi_ppm[i] + d.koi_err_ppm[i]); }
    lo -= 6; hi += 6;
    const X = (p) => pad.l + ((p + 0.5) / 1) * (w - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
    const ink = css("--ink"), ink3 = css("--ink-3"), line = css("--line"), acc = css("--accent"), src = css("--src");
    const theme = document.documentElement.dataset.theme;
    const fitColor = css("--fit");
    g.clearRect(0, 0, w, h);
    g.font = `500 11px ${css("--f-mono")}`;
    if (o.axes) {
      g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = ink3;
      for (let v = Math.ceil(lo / 20) * 20; v <= hi; v += 20) {
        g.beginPath(); g.moveTo(pad.l, Y(v)); g.lineTo(w - pad.r, Y(v)); g.stroke();
        g.fillText(`${v > 0 ? "+" : ""}${v}`, 6, Y(v) + 4);
      }
      for (const p of [-0.5, -0.25, 0, 0.25, 0.5]) g.fillText(p.toFixed(2), X(p) - 12, h - 12);
      g.fillText("ppm", 6, pad.t + 2);
      
    }
    // progress: points reveal left to right, then the fits draw
    const pPts = Math.min(1, t), pFit = Math.max(0, Math.min(1, t - 0.9));
    const ease = (x) => 1 - (1 - x) ** 3;
    const shown = Math.floor(ease(pPts) * n);
    if (o.show.planet) {
      // the planet model: one box dip at phase 0, flat elsewhere (fitted depth from the data)
      const inDip = d.phase.map((p) => Math.abs(p) < 0.03);
      const out = d.koi_ppm.filter((_, i) => !inDip[i]), dip = d.koi_ppm.filter((_, i) => inDip[i]);
      const base = out.reduce((a, b) => a + b, 0) / out.length, depth = dip.reduce((a, b) => a + b, 0) / dip.length;
      g.strokeStyle = ink3; g.lineWidth = 1.5; g.setLineDash([5, 5]);
      g.beginPath();
      d.phase.forEach((p, i) => { const v = inDip[i] ? depth : base; i ? g.lineTo(X(p), Y(v)) : g.moveTo(X(p), Y(v)); });
      g.stroke(); g.setLineDash([]);
    }
    if (o.show.koi) {
      for (let i = 0; i < shown; i++) {
        const x = X(d.phase[i]), y = Y(d.koi_ppm[i]);
        if (o.bars) {
          g.strokeStyle = ink3; g.lineWidth = 1; g.beginPath();
          g.moveTo(x, Y(d.koi_ppm[i] - d.koi_err_ppm[i])); g.lineTo(x, Y(d.koi_ppm[i] + d.koi_err_ppm[i])); g.stroke();
        }
        g.fillStyle = ink; g.beginPath(); g.arc(x, y, o.axes ? 2.6 : 2, 0, Math.PI * 2); g.fill();
      }
    }
    if (o.show.binary && pFit > 0) {
      const m = Math.floor(ease(pFit) * (n - 1)) + 1;
      g.strokeStyle = fitColor; g.lineWidth = o.axes ? 2.4 : 2; g.lineJoin = "round";
      g.beginPath();
      for (let i = 0; i < m; i++) { const x = X(d.phase[i]), y = Y(d.binary_scaled_ppm[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    return t < 2;
  }

  function tick() { t += 1 / 75; const more = draw(); raf = more ? requestAnimationFrame(tick) : 0; }
  const start = () => { if (started) return; started = true; reduced ? draw() : (raf = requestAnimationFrame(tick)); };

  load().then((data) => {
    d = data;
    near(cv, start, "-10% 0px");
    new ResizeObserver(() => { if (started && !raf) draw(); }).observe(cv);
    addEventListener("themechange", () => { if (started && !raf) draw(); });
  });
  return {
    set(show) { Object.assign(o.show, show); if (d && started && !raf) draw(); },
    replay() { if (!d || reduced) return; cancelAnimationFrame(raf); t = 0; raf = requestAnimationFrame(tick); },
  };
}
