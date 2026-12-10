// The closing wordmark: PHANTOM set wide, filled with the real Kepler field (a photographic plate).
import { reduced, css, fit, near } from "./site.js";

export async function mountWord(cv) {
  const buf = await fetch("data/sky.bin").then((r) => r.arrayBuffer());
  const dv = new DataView(buf), n = dv.getUint32(0, true);
  const pts = [];
  for (let i = 0, o = 4; i < n; i++, o += 5) pts.push([dv.getInt16(o, true) / 1000, dv.getInt16(o + 2, true) / 1000, dv.getUint8(o + 4) / 10]);
  await document.fonts.load('900 200px "Archivo"').catch(() => {});
  let t = reduced ? 1 : 0, raf = 0, t0 = 0;
  let S = fit(cv), K = null;
  const colours = () => { K = { star: css("--star"), line: css("--line-2"), bg2: css("--bg-2") }; };
  colours();

  function draw() {
    const { g, w, h } = S;
    const { star, line } = K;
    g.clearRect(0, 0, w, h);
    let size = h * 0.98;
    g.font = `900 ${size}px Archivo`;
    if ("fontStretch" in g) g.fontStretch = "expanded";
    const m = g.measureText("PHANTOM");
    size *= w / m.width; g.font = `900 ${size}px Archivo`;
    if ("fontStretch" in g) g.fontStretch = "expanded";
    size *= w / g.measureText("PHANTOM").width; g.font = `900 ${size}px Archivo`;
    if ("fontStretch" in g) g.fontStretch = "expanded";
    g.textBaseline = "alphabetic";
    const base = h * 0.9;
    // stars inside the letters
    g.save();
    g.beginPath();
    g.fillStyle = "#000";
    g.fillText("PHANTOM", 0, base);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = K.bg2;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-atop";
    const sx = w / 16.5, sy = h / 4.2, e = 1 - (1 - t) ** 3;
    for (const [x, y, mag] of pts) {
      if (y < -2.2 || y > 2.2) continue;
      const a = Math.max(0.25, Math.min(1, (16.5 - mag) / 5)) * e;
      const s = mag < 11 ? 2.4 : mag < 13 ? 1.7 : 1.2;
      g.fillStyle = `rgba(${star},${a})`;
      g.fillRect(w / 2 + x * sx, h / 2 - y * sy, s, s);
    }
    g.restore();
    g.lineWidth = 1.2; g.strokeStyle = line;
    g.strokeText("PHANTOM", 0, base);
  }
  const tick = (now) => { t = Math.min(1, (now - t0) / 1300); draw(); raf = t < 1 ? requestAnimationFrame(tick) : 0; };
  near(cv, () => { if (reduced) return draw(); t0 = performance.now(); raf = requestAnimationFrame(tick); }, "0px");
  new ResizeObserver(() => { S = fit(cv); if (!raf && t > 0) draw(); }).observe(cv);
  addEventListener("themechange", () => { colours(); if (!raf && t > 0) draw(); });
}
