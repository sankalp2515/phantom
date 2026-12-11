// The TESS answer on a map: every star the point index returned within 3′, then a zoom onto the target's
// neighbourhood at the scale of a 21″ TESS pixel, where the matching signal's star sits. Drawn from the rows the
// worker returned (the AROUND and NEIGHBOURS queries); nothing is placed by hand.
import { css, fit, reduced, watch } from "./site.js";

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PIX = 21;   // arcsec, one TESS pixel

function rgb(v) {
  v = v.trim();
  if (v.startsWith("#")) { const n = parseInt(v.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  return v.split(",").map(Number);
}
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function mountTessMap({ canvas, tip }) {
  let D = null, t0 = 0, raf = 0, active = false, onScreen = true, K = null, hits = [], S = null;
  function colours() {
    const light = document.documentElement.dataset.theme === "light";
    K = { light, ink: rgb(css("--ink")), ink2: rgb(css("--ink-2")), ink3: rgb(css("--ink-3")), line: rgb(css("--line-2")),
          acc: rgb(css("--accent-ink")), src: rgb(css("--src")), col: rgb(css("--r-col")), star: rgb(css("--star")),
          bad: light ? [190, 32, 32] : [255, 93, 93], warn: rgb(css("--r-optics")) };
  }
  colours();
  addEventListener("themechange", () => { colours(); if (!raf) draw(performance.now()); });
  new ResizeObserver(() => { if (active) { S = null; if (!raf) draw(performance.now()); } }).observe(canvas);
  watch(canvas, (v) => { onScreen = v; loop(); });

  function prepare(w) {
    const r = w.res, C = w.constants;
    const off = (ra, dec) => ({
      x: -(ra - r.ra) * Math.cos((r.dec * Math.PI) / 180) * 3600,   // east left
      y: (dec - r.dec) * 3600,                                        // north up
    });
    const own = r.star || null;
    const stars = w.around.map((s) => ({ ...s, ...off(s.ra, s.dec), eb: s.srcs.includes("GaiaEB"), toi: s.srcs.includes("TOI"), own: s.star === own }));
    const top = r.matches[0] || null;
    const byStar = new Map();
    for (const m of r.matches) if (!byStar.has(m.star)) byStar.set(m.star, m);
    const matched = [...byStar.values()].slice(0, 5).map((m, i) => {
      const s = stars.find((x) => x.star === m.star) || { ...off(m.ra, m.dec) };
      return { m, x: s.x, y: s.y, i, lead: i === 0 && m.plausible };
    });
    // zoom to the matches if any is close, else stay on the whole search
    const near = matched.map((x) => Math.hypot(x.x, x.y));
    const zoomR = near.length ? clamp(Math.max(...near) * 3.2, 0.9 * PIX, C.RADIUS) : C.RADIUS * 1.08;
    D = { w, r, C, stars, matched, top, zoomR, zooms: near.length > 0, fullR: C.RADIUS * 1.12 };
    hits = [];
  }

  function draw(now) {
    if (!S) S = fit(canvas);
    const { g, w: W, h: H } = S;
    g.clearRect(0, 0, W, H);
    hits = [];
    if (!D) return false;
    const t = reduced ? 99 : (now - t0) / 1000;
    const z = D.zooms ? ease(seg(t, 1.6, 2.8)) : 0;                       // 0: whole 3′ search, 1: zoomed on the matches
    const R = D.fullR + (D.zoomR - D.fullR) * z;
    const sc = (Math.min(W, H) / 2 - 16) / R, cx = W / 2, cy = H / 2;
    const P = (o) => ({ x: cx + o.x * sc, y: cy - o.y * sc });
    const font = (px, w = 500) => `${w} ${px}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    const label = (s, x, y, c, a = 1, px = 11.5, align = "left", w = 500) => { if (a <= 0) return; g.globalAlpha = a; g.fillStyle = rgba(c, 1); g.font = font(px, w); g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y); g.globalAlpha = 1; };

    // the 21″ pixel grid, centred on the target (TESS's real grid is not aligned to it; this is its scale)
    const ga = seg(t, 0, 0.6) * (0.35 + 0.65 * z);
    if (ga > 0) {
      g.strokeStyle = rgba(K.line, 0.55 * ga); g.lineWidth = 1;
      const n = Math.ceil(Math.max(W, H) / 2 / sc / PIX) + 1;
      g.beginPath();
      for (let i = -n; i <= n; i++) {
        const x = cx + (i + 0.5) * PIX * sc, y = cy + (i + 0.5) * PIX * sc;
        g.moveTo(x, 0); g.lineTo(x, H); g.moveTo(0, y); g.lineTo(W, y);
      }
      g.stroke();
      g.strokeStyle = rgba(K.acc, 0.7 * ga); g.lineWidth = 1.4;
      g.strokeRect(cx - (PIX / 2) * sc, cy - (PIX / 2) * sc, PIX * sc, PIX * sc);
      if (z > 0.6 && D.zooms) label("one 21″ TESS pixel, centred on the target", cx - (PIX / 2) * sc, cy - (PIX / 2) * sc - 9, K.acc, ga * seg(z, 0.6, 1), 11);
    }
    // the point-index search: a ring that sweeps out to 3′
    const ring = ease(seg(t, 0.1, 1.1));
    g.strokeStyle = rgba(K.acc, 0.8); g.setLineDash([4, 5]); g.lineWidth = 1.3;
    g.beginPath(); g.arc(cx, cy, D.C.RADIUS * sc * ring, 0, 7); g.stroke(); g.setLineDash([]);
    if (z < 0.4) label(`3′ search · point.distance · ${D.stars.length} star${D.stars.length === 1 ? "" : "s"}`, cx + D.C.RADIUS * sc * 0.72, cy - D.C.RADIUS * sc * 0.72 - 6, K.acc, seg(t, 0.8, 1.2) * (1 - z / 0.4), 11.5, "left");

    // every star the search returned
    for (const s of D.stars) {
      const d = Math.hypot(s.x, s.y); if (d > D.C.RADIUS * ring + 1) continue;
      const p = P(s); if (p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) continue;
      const r = clamp(5.2 - (s.mag - 9) * 0.45, 1.6, 6) * (0.75 + 0.5 * z);
      g.fillStyle = rgba(s.eb ? K.warn : K.star, s.own ? 0 : 0.75);
      if (s.eb) { g.beginPath(); g.moveTo(p.x, p.y - r - 1); g.lineTo(p.x + r + 1, p.y); g.lineTo(p.x, p.y + r + 1); g.lineTo(p.x - r - 1, p.y); g.closePath(); g.fill(); }
      else if (!s.own) { g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); }
      hits.push({ x: p.x, y: p.y, r: Math.max(6, r + 2), html: `<b>(:Star {id: "${esc(s.star)}"})</b><br>${d.toFixed(1)}″ away · ${s.band === "T" ? "T" : "G−0.5"} ${s.mag ? s.mag.toFixed(1) : "?"}<br>${s.nsig} signal(s)${s.eb ? " · Gaia eclipsing binary" : ""}${s.toi ? " · TOI host" : ""}` });
    }

    // the matching signals: an edge from the target, and what each would need to make the dip
    const ma = seg(t, 2.2, 3.0);
    D.matched.forEach((u, i) => {
      const p = P(u), a = seg(t, 2.4 + i * 0.15, 3.0 + i * 0.15);
      if (a <= 0) return;
      const c = u.lead ? K.src : u.m.plausible ? K.ink2 : K.ink3;
      if (!u.m.same_star) {
        g.strokeStyle = rgba(c, 0.9 * a); g.lineWidth = u.lead ? 2 : 1.2; g.setLineDash(u.m.tsig === null ? [5, 4] : []);
        const q = { x: cx + (p.x - cx) * ease(a), y: cy + (p.y - cy) * ease(a) };
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(q.x, q.y); g.stroke(); g.setLineDash([]);
      }
      g.fillStyle = rgba(c, a);
      if (u.lead && !reduced) { const pr = 10 + 6 * (0.5 + 0.5 * Math.sin(now / 300)); g.strokeStyle = rgba(c, 0.35 * a); g.beginPath(); g.arc(p.x, p.y, pr, 0, 7); g.stroke(); }
      g.beginPath(); g.arc(p.x, p.y, u.lead ? 6.5 : 4.5, 0, 7); g.fill();
      // labels to the side that has room
      // a star at the target's own position is labelled under the target's name, centred
      const right = p.x < W * 0.62;
      const lx = u.m.same_star ? cx : p.x + (right ? 14 : -14), al = u.m.same_star ? "center" : right ? "left" : "right";
      const ly = u.m.same_star ? cy + 54 : p.y + (i % 2 ? 14 : -6) * (D.matched.length > 2 ? 1 : 0);
      label(`${u.m.src === "GaiaEB" ? u.m.star : u.m.signal}`, lx, ly - 8, c, a, 12, al, 600);
      const timing = u.m.tsig === null ? "no eclipse time" : `${u.m.resid_h} h off (${u.m.tsig}σ)`;
      label(`${u.m.sep}″ · ${u.m.ratio === 1 ? "same period" : "1:" + u.m.ratio} (${u.m.psig}σ) · ${timing}`, lx, ly + 8, K.ink2, a, 11, al);
      if (u.m.needed_depth) label(`needs a ${Math.round(100 * u.m.needed_depth)}% eclipse${u.m.src === "GaiaEB" ? ` · Gaia measures ${Math.round(100 * u.m.depth)}%` : ""}`, lx, ly + 23, u.m.plausible ? K.ink3 : K.bad, a, 11, al);
      hits.push({ x: p.x, y: p.y, r: 10, html: `<b>(:Signal {id: "${esc(u.m.signal)}"})</b> on ${esc(u.m.star)}<br>${u.m.src} · period ${u.m.period} d · ${u.m.ratio}:1 · ${u.m.psig}σ<br>transit time: ${esc(timing)}${u.m.needed_depth ? `<br>would need a ${(100 * u.m.needed_depth).toFixed(1)}% eclipse` : ""}${u.m.plausible ? "" : "<br>too faint to make this dip"}` });
    });
    if (!D.matched.length && t > 1.2) label("no catalogued star within 3′ runs on this clock", cx, cy + 50, K.ink3, seg(t, 1.2, 1.8), 12, "center");

    // the target
    g.strokeStyle = rgba(K.ink, 1); g.lineWidth = 1.8;
    g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(cx - 15, cy); g.lineTo(cx - 10, cy); g.moveTo(cx + 10, cy); g.lineTo(cx + 15, cy);
    g.moveTo(cx, cy - 15); g.lineTo(cx, cy - 10); g.moveTo(cx, cy + 10); g.lineTo(cx, cy + 15); g.stroke();
    label(D.r.toi || "your target", cx, cy + 26, K.ink, 1, 12, "center", 600);
    hits.push({ x: cx, y: cy, r: 12, html: `<b>${esc(D.r.toi || "target")}</b>${D.r.star ? ` on ${esc(D.r.star)}` : ""}<br>RA ${(+D.r.ra).toFixed(5)}, Dec ${(+D.r.dec).toFixed(5)}${D.r.tmag ? `, T ${(+D.r.tmag).toFixed(2)}` : ""}<br>period ${D.r.period} d${D.r.depth ? ` · depth ${Math.round(D.r.depth * 1e6).toLocaleString("en-US")} ppm` : ""}` });

    // caption and scale
    label(z > 0.5 ? "ZOOMED TO ONE 21″ PIXEL AROUND THE TARGET · north up, east left" : "TESS · every catalogued star within 3′ · north up, east left", 14, 18, K.ink3, 1, 11);
    const bar = PIX * sc;
    if (bar > 18 && bar < W / 3) { g.strokeStyle = rgba(K.ink3, 1); g.lineWidth = 1.5; g.beginPath(); g.moveTo(W - 20 - bar, H - 18); g.lineTo(W - 20, H - 18); g.stroke(); label("21″", W - 20 - bar / 2, H - 30, K.ink3, 1, 11, "center"); }
    label("● star  ◆ Gaia eclipsing binary  ● matching signal", 14, H - 16, K.ink3, ma, 11);
    return !reduced;
  }

  function loop() {
    const want = active && onScreen && D && !reduced;
    if (want && !raf) { const step = (now) => { raf = draw(now) ? requestAnimationFrame(step) : 0; }; raf = requestAnimationFrame(step); }
    else if (!want && raf) { cancelAnimationFrame(raf); raf = 0; if (active) draw(performance.now()); }
    else if (!want && active) draw(performance.now());
  }

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const h = [...hits].reverse().find((n) => Math.hypot(n.x - x, n.y - y) < n.r + 3);
    if (!h) { tip.classList.remove("on"); canvas.style.cursor = ""; return; }
    tip.innerHTML = h.html; tip.classList.add("on"); canvas.style.cursor = "help";
    tip.style.left = `${Math.min(x + 14, r.width - 300)}px`; tip.style.top = `${Math.min(y + 14, r.height - 90)}px`;
  });
  canvas.addEventListener("pointerleave", () => tip.classList.remove("on"));

  return {
    show(w) { prepare(w); t0 = performance.now(); S = null; loop(); },
    replay() { if (D) { t0 = performance.now(); loop(); } },
    setActive(on) { active = on; S = null; loop(); },
    clear() { D = null; loop(); },
  };
}
