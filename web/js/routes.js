// The three routes, on Kepler's 21-module focal plane. Each pulse is the route the light takes;
// the numbers beside each source are the real separations from the three worked examples.
import { reduced, css, fit, watch } from "./site.js";

// Kepler module numbers on the 5x5 grid (corners empty)
export const MODULES = [
  [0, 2, 3, 4, 0], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15], [16, 17, 18, 19, 20], [0, 22, 23, 24, 0],
];

export function mountRoutes(box) {
  const cv = box.querySelector("canvas");
  const btns = [...document.querySelectorAll("[data-route]")];
  const pauseBtn = box.querySelector(".pause");
  let active = null, paused = reduced, visible = true, raf = 0, t0 = performance.now(), tPaused = 0;

  const cell = 0.184, gap = 0.012, off = (1 - (5 * cell + 4 * gap)) / 2;
  const mod = (r, c) => [off + c * (cell + gap), off + r * (cell + gap)];
  const [m9x, m9y] = mod(1, 3);
  const T = [m9x + cell * 0.36, m9y + cell * 0.7];
  const S1 = [T[0] + cell * 0.33, T[1] + cell * 0.16];         // sky neighbour
  const S3 = [T[0], m9y + cell * 0.14];                        // same column, ~500 rows up
  const C = [0.5, 0.5];
  const S2 = [2 * C[0] - T[0] - cell * 0.04, 2 * C[1] - T[1] + cell * 0.05]; // mirrored through the centre

  // measured on resize, colours on theme change: never inside a frame
  let S = null, K = null;
  const measure = () => { S = fit(cv); };
  const colours = () => {
    K = { ink: css("--ink"), ink3: css("--ink-3"), line: css("--line"), line2: css("--line-2"), bg3: css("--bg-3"), bg: css("--bg"),
      col: { sky: css("--r-sky"), optics: css("--r-optics"), column: css("--r-col") }, mono: css("--f-mono") };
  };
  measure(); colours();

  function draw(now) {
    const { g, w } = S;
    const P = ([x, y]) => [x * w, y * w];
    const { ink, ink3, line, line2, bg3, col, mono } = K;
    g.clearRect(0, 0, w, w);
    // the focal plane
    g.font = `500 ${Math.max(10, w * 0.016)}px ${mono}`;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const m = MODULES[r][c]; if (!m) continue;
      const [x, y] = P(mod(r, c)), s = cell * w;
      g.fillStyle = bg3; g.fillRect(x, y, s, s);
      g.strokeStyle = line; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + s / 2, y); g.lineTo(x + s / 2, y + s); g.moveTo(x, y + s / 2); g.lineTo(x + s, y + s / 2); g.stroke();
      g.fillStyle = ink3; g.fillText(String(m), x + 6, y + 6 + w * 0.016);
    }
    // centre of the field
    const [cx, cy] = P(C);
    g.strokeStyle = line2; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx - 10, cy); g.lineTo(cx + 10, cy); g.moveTo(cx, cy - 10); g.lineTo(cx, cy + 10); g.stroke();

    const ph = (k) => (((now / 1000) + k * 1.07) % 3.2) / 3.2;   // each route's own clock
    const alpha = (k) => (active && active !== k ? 0.16 : 1);
    const [tx, ty] = P(T);
    let hit = 0;

    // column: the shared column, and charge running down it
    {
      g.globalAlpha = alpha("column");
      const [sx, sy] = P(S3);
      g.fillStyle = col.column; g.globalAlpha *= 0.14;
      g.fillRect(sx - 4, P([0, m9y])[1], 8, cell * w);
      g.globalAlpha = alpha("column");
      g.strokeStyle = col.column; g.lineWidth = 1.5; g.setLineDash([2, 4]);
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
      if (!reduced) {
        const p = ph(2), y = sy + (ty - sy) * Math.min(1, p * 1.25);
        const grad = g.createLinearGradient(sx, y - 40, sx, y);
        grad.addColorStop(0, "transparent"); grad.addColorStop(1, col.column);
        g.strokeStyle = grad; g.lineWidth = 4; g.beginPath(); g.moveTo(sx, Math.max(sy, y - 40)); g.lineTo(sx, y); g.stroke();
        if (p * 1.25 > 0.98 && p * 1.25 < 1.2) hit = Math.max(hit, alpha("column"));
      }
      star(g, sx, sy, 5, col.column);
      label(g, "column · 1,990″", sx - 12, sy + 4, col.column, mono, w, true);
    }
    // optics: off the optics, through the centre, onto the mirrored position
    {
      g.globalAlpha = alpha("optics");
      const [sx, sy] = P(S2);
      g.strokeStyle = col.optics; g.lineWidth = 1.5; g.setLineDash([6, 5]);
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(cx, cy); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
      if (!reduced) {
        const p = Math.min(1, ph(1) * 1.2);
        const [px, py] = p < 0.5 ? [sx + (cx - sx) * p * 2, sy + (cy - sy) * p * 2] : [cx + (tx - cx) * (p - 0.5) * 2, cy + (ty - cy) * (p - 0.5) * 2];
        g.fillStyle = col.optics; g.beginPath(); g.arc(px, py, 4, 0, Math.PI * 2); g.fill();
        if (ph(1) * 1.2 > 0.98 && ph(1) * 1.2 < 1.2) hit = Math.max(hit, alpha("optics"));
      }
      star(g, sx, sy, 6, col.optics);
      label(g, "optics · 41,461″", sx + 12, sy + 4, col.optics, mono, w);
    }
    // sky: the source's light spreads out past your star
    {
      g.globalAlpha = alpha("sky");
      const [sx, sy] = P(S1), reach = Math.hypot(tx - sx, ty - sy) * 1.35;
      g.strokeStyle = col.sky; g.lineWidth = 1; g.setLineDash([2, 4]);
      g.beginPath(); g.arc(sx, sy, reach, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      if (!reduced) {
        const p = ph(0), r = reach * Math.min(1, p * 1.15);
        g.globalAlpha = alpha("sky") * (1 - p) * 0.9;
        g.strokeStyle = col.sky; g.lineWidth = 3; g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = alpha("sky");
        const dT = Math.hypot(tx - sx, ty - sy);
        if (r > dT - 3 && r < dT + 14) hit = Math.max(hit, alpha("sky"));
      }
      star(g, sx, sy, 7, col.sky);
      label(g, "sky · 132″", sx + 14, sy + 26, col.sky, mono, w);
    }
    g.globalAlpha = 1;
    // your star: it dims when light arrives (the false dip)
    g.strokeStyle = ink; g.lineWidth = 1.8;
    g.beginPath(); g.arc(tx, ty, 9 + hit * 4, 0, Math.PI * 2); g.stroke();
    g.fillStyle = ink; g.globalAlpha = 1 - hit * 0.55;
    g.beginPath(); g.arc(tx, ty, 3.5, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    label(g, "your star", tx - 16, ty + 4, ink, mono, w, true);
  }
  function star(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  function label(g, s, x, y, c, mono, w, left = false) {
    g.font = `500 ${Math.max(10.5, w * 0.019)}px ${mono}`;
    const tw = g.measureText(s).width, pad = 4;
    const lx = left ? x - tw : x;
    g.save(); g.fillStyle = K.bg; g.globalAlpha *= 0.85; g.fillRect(lx - pad, y - 12, tw + pad * 2, 17); g.restore();
    g.fillStyle = c; g.fillText(s, lx, y);
  }

  const loop = (now) => { draw(now - t0); raf = !paused && visible ? requestAnimationFrame(loop) : 0; };
  const go = () => { if (!raf && !paused && visible) raf = requestAnimationFrame(loop); };
  const still = () => draw(tPaused);

  btns.forEach((b) => {
    const on = () => { active = b.dataset.route; btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); if (paused) still(); };
    b.addEventListener("pointerenter", on); b.addEventListener("focus", on); b.addEventListener("click", on);
  });
  document.querySelector(".routes-list")?.addEventListener("pointerleave", () => {
    active = null; btns.forEach((x) => x.setAttribute("aria-pressed", "false")); if (paused) still();
  });
  pauseBtn?.addEventListener("click", () => {
    paused = !paused;
    pauseBtn.textContent = paused ? "Play" : "Pause";
    pauseBtn.setAttribute("aria-label", paused ? "Play the route animation" : "Pause the route animation");
    if (paused) { tPaused = performance.now() - t0; cancelAnimationFrame(raf); raf = 0; still(); }
    else { t0 = performance.now() - tPaused; go(); }
  });
  if (reduced && pauseBtn) pauseBtn.hidden = true;
  watch(cv, (v) => { visible = v; v ? (paused ? still() : go()) : (cancelAnimationFrame(raf), raf = 0); });
  new ResizeObserver(() => { measure(); if (paused || !raf) still(); }).observe(cv);
  addEventListener("themechange", () => { colours(); if (paused || !raf) still(); });
  still();
}
