// The hero: all 19,803 Kepler stars with a catalogued signal, drawn from the real snapshot.
// A loupe magnifies the field and shows how far each bright star's light spreads (the same
// reach Phantom's Cypher uses). At rest it sits on KOI-3132.01, inside the light of the
// eclipsing binary 132" away.
import { reduced, css, fit, watch } from "./site.js";

const prfReach = (m) => 55.0 * Math.sqrt(10 ** (-0.4 * m + 6.0) + 1.0); // arcsec

export async function mountSky(cv) {
  const [buf, routes] = await Promise.all([
    fetch("data/sky.bin").then((r) => r.arrayBuffer()),
    fetch("data/routes.json").then((r) => r.json()),
  ]);
  const dv = new DataView(buf), n = dv.getUint32(0, true);
  const X = new Float32Array(n), Y = new Float32Array(n), M = new Float32Array(n);
  for (let i = 0, o = 4; i < n; i++, o += 5) {
    X[i] = dv.getInt16(o, true) / 1000; Y[i] = dv.getInt16(o + 2, true) / 1000; M[i] = dv.getUint8(o + 4) / 10;
  }
  // spatial buckets (0.25 deg) for the loupe
  const B = 0.25, buckets = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.floor(X[i] / B)},${Math.floor(Y[i] / B)}`;
    (buckets.get(k) || buckets.set(k, []).get(k)).push(i);
  }
  const sky = routes.routes.find((r) => r.via === "sky");
  const T = sky.target, S = sky.source;

  let w = 0, h = 0, g, base = document.createElement("canvas"), scale = 1, cx = 0, cy = 0;
  const ZOOM = 16;
  const lens = { x: 0, y: 0, tx: 0, ty: 0, r: 120, follow: false };
  let enterT = reduced ? 1 : 0, running = false, visible = true, raf = 0, tStart = 0, tPrev = 0;
  // colours are read on theme change, never inside a frame
  let K = null;
  const colours = () => { K = { star: css("--star"), ink: css("--ink"), ink3: css("--ink-3"), src: css("--src"), bg2: css("--bg-2"), mono: css("--f-mono") }; };
  colours();

  const toPx = (x, y) => [cx + x * scale, cy - y * scale];
  const toSky = (px, py) => [(px - cx) / scale, (cy - py) / scale];

  function layout() {
    ({ g, w, h } = fit(cv));
    const wide = w > 820;
    scale = (wide ? h * 1.02 : Math.max(h * 0.8, w * 1.05)) / 15.5;
    cx = wide ? w * 0.8 : w * 0.5 - T.x * scale;
    cy = wide ? h * 0.47 : h * 0.5 + T.y * scale;
    lens.r = wide ? Math.min(150, h * 0.17) : Math.min(96, h * 0.4);
    const [ax, ay] = toPx(T.x, T.y);
    if (!lens.follow) { lens.x = lens.tx = ax; lens.y = lens.ty = ay; }
    drawBase();
  }

  function drawBase() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    base.width = Math.round(w * d); base.height = Math.round(h * d);
    const b = base.getContext("2d");
    b.setTransform(d, 0, 0, d, 0, 0);
    const star = K.star;
    for (let i = 0; i < n; i++) {
      const [x, y] = toPx(X[i], Y[i]);
      if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
      const a = Math.max(0.16, Math.min(0.9, (16.8 - M[i]) / 7));
      const s = M[i] < 10 ? 2 : M[i] < 12.5 ? 1.5 : 1.1;
      b.fillStyle = `rgba(${star},${a})`;
      b.fillRect(x - s / 2, y - s / 2, s, s);
    }
  }

  function frame(now) {
    raf = 0;
    if (!tStart) tStart = tPrev = now;
    const dt = Math.min(64, now - tPrev); tPrev = now;
    g.clearRect(0, 0, w, h);
    // entrance: the plate develops once, brightest stars first
    if (enterT < 1) enterT = Math.min(1, (now - tStart) / 1200);
    const e = 1 - (1 - enterT) ** 3;
    g.globalAlpha = e;
    g.drawImage(base, 0, 0, w, h);
    g.globalAlpha = 1;
    // the loupe glides (critically damped feel)
    const k = 1 - Math.pow(1 - 0.14, dt / 16.67);   // same glide at any frame rate
    lens.x += (lens.tx - lens.x) * k;
    lens.y += (lens.ty - lens.y) * k;
    if (e > 0.4) drawLens(Math.min(1, (e - 0.4) / 0.6));
    const moving = Math.abs(lens.tx - lens.x) > 0.3 || Math.abs(lens.ty - lens.y) > 0.3 || enterT < 1;
    if (moving && visible) raf = requestAnimationFrame(frame);
    else running = false;
  }
  const kick = () => { if (!running && visible) { running = true; raf = requestAnimationFrame(frame); } };

  function drawLens(alpha) {
    const { x: lx, y: ly, r } = lens;
    const { star, ink, src } = K;
    const [sx0, sy0] = toSky(lx, ly);
    const zs = scale * ZOOM;
    const Z = (px, py) => [lx + (px - sx0) * zs, ly - (py - sy0) * zs];
    g.save();
    g.globalAlpha = alpha;
    g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2);
    g.fillStyle = K.bg2; g.fill();
    g.clip();
    const span = r / zs + 0.3;
    const bx0 = Math.floor((sx0 - span) / B), bx1 = Math.floor((sx0 + span) / B);
    const by0 = Math.floor((sy0 - span) / B), by1 = Math.floor((sy0 + span) / B);
    const list = [];
    for (let bx = bx0; bx <= bx1; bx++) for (let by = by0; by <= by1; by++) {
      const L = buckets.get(`${bx},${by}`); if (L) list.push(...L);
    }
    // light spread first, under the stars
    for (const i of list) {
      if (M[i] > 12.6 || (X[i] === S.x && Y[i] === S.y)) continue;
      const [x, y] = Z(X[i], Y[i]);
      const rr = (prfReach(M[i]) / 3600) * zs;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2);
      g.fillStyle = `rgba(${star},0.035)`; g.fill();
      g.strokeStyle = `rgba(${star},0.12)`; g.lineWidth = 1; g.stroke();
    }
    for (const i of list) {
      const [x, y] = Z(X[i], Y[i]);
      const s = Math.max(2, (16.5 - M[i]) * 1.1);
      g.fillStyle = `rgba(${star},${Math.max(0.35, Math.min(1, (17 - M[i]) / 6))})`;
      g.beginPath(); g.arc(x, y, s / 2, 0, Math.PI * 2); g.fill();
    }
    // the real case, always marked when it is in view
    const [tx, ty] = Z(T.x, T.y), [bx, by] = Z(S.x, S.y);
    if (Math.hypot(tx - lx, ty - ly) < r + 40) {
      const rr = (prfReach(S.kepmag) / 3600) * zs;
      g.beginPath(); g.arc(bx, by, rr, 0, Math.PI * 2);
      g.strokeStyle = src; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.stroke(); g.setLineDash([]);
      g.fillStyle = src; g.beginPath(); g.arc(bx, by, 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = ink; g.lineWidth = 1.6;
      g.beginPath(); g.arc(tx, ty, 8, 0, Math.PI * 2); g.stroke();
      g.font = `500 11px ${K.mono}`; g.fillStyle = ink;
      g.fillText("KOI-3132.01", tx + 13, ty + 4);
      g.fillStyle = src; g.fillText("KIC 9541127", bx + 10, by + 18);
    }
    g.restore();
    g.globalAlpha = alpha;
    g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2);
    g.strokeStyle = ink; g.lineWidth = 1.2; g.stroke();
    // ticks
    g.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      g.moveTo(lx + Math.cos(a) * r, ly + Math.sin(a) * r);
      g.lineTo(lx + Math.cos(a) * (r + 8), ly + Math.sin(a) * (r + 8));
    }
    g.stroke();
    g.font = `500 11px ${K.mono}`; g.fillStyle = K.ink3;
    g.fillText(`×${ZOOM}`, lx + r * 0.72 + 6, ly + r * 0.72 + 12);
    g.globalAlpha = 1;
  }

  const hero = cv.closest(".hero");
  const fine = matchMedia("(pointer: fine)").matches;
  if (fine && !reduced) {
    hero.addEventListener("pointermove", (ev) => {
      if (ev.target.closest("a,button")) return;
      const r = cv.getBoundingClientRect();
      lens.follow = true; lens.tx = ev.clientX - r.left; lens.ty = ev.clientY - r.top; kick();
    });
    hero.addEventListener("pointerleave", () => {
      lens.follow = false; [lens.tx, lens.ty] = toPx(T.x, T.y); kick();
    });
  }
  watch(cv, (v) => { visible = v; if (v) kick(); });
  new ResizeObserver(() => { layout(); kick(); }).observe(cv);
  addEventListener("themechange", () => { colours(); drawBase(); kick(); });
  layout();
  kick();
}
