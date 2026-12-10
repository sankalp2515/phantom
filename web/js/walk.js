// The graph walk: the subgraph Relate traversed for one answer, drawn from the live query rows.
// Every node and edge on this canvas is a row the worker's "walk" handler returned: the target's
// IMAGED_ON columns per season, the NEXT chain 5 hops each way, the stars on it, the sky neighbours,
// the stars with a matching :Signal, and same-period look-alikes with the reason each was not named.
// A second layout ("around the star") puts the same nodes at their true sky positions; the
// toggle tweens between the two.
import { prfReach } from "../phantom.js";
import { css, reduced, watch } from "./site.js";

const W = 1600, H = 900, CX = 640, STEP = 28, LANES = [205, 375, 545, 715];
const TPOS = { x: 175, y: 460 }, SX = 1090, GX = 1225;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, p) => a + (b - a) * p;
const n0 = (x) => Math.round(x).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MECH_WORDS = { "Direct-PRF": "sky", "Col-Anomaly": "detector column", "Cross-Talk": "readout cross-talk", "Reflection": "optics" };

export function bearing(ra1, dec1, ra2, dec2) {
  const r = Math.PI / 180, y = Math.sin((ra2 - ra1) * r) * Math.cos(dec2 * r);
  const x = Math.cos(dec1 * r) * Math.sin(dec2 * r) - Math.sin(dec1 * r) * Math.cos(dec2 * r) * Math.cos((ra2 - ra1) * r);
  return ((Math.atan2(y, x) / r) % 360 + 360) % 360;
}
function sepDeg(a, b) {
  const r = Math.PI / 180, c = Math.sin(a.dec * r) * Math.sin(b.dec * r) + Math.cos(a.dec * r) * Math.cos(b.dec * r) * Math.cos((a.ra - b.ra) * r);
  return Math.acos(clamp(c, -1, 1)) / r;
}
// site.css colours come as #rrggbb or as an "r, g, b" triplet (--star)
function rgb(v) {
  v = v.trim();
  if (v.startsWith("#")) { const n = parseInt(v.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  return v.split(",").map(Number);
}
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function mountWalk({ canvas, tip, onStage = () => {} }) {
  const g = canvas.getContext("2d");
  let R = null, L = null, built = 0, mapTarget = 0, mapFrom = 0, mapAt = 0, mapMode = 0;
  let hits = [], raf = 0, active = false, onScreen = true, K = null, view = { s: 1, ox: 0, oy: 0 }, lastStage = -1;

  function colours() {
    const light = document.documentElement.dataset.theme === "light";
    K = {
      light, ink: rgb(css("--ink")), ink2: rgb(css("--ink-2")), ink3: rgb(css("--ink-3")), line2: rgb(css("--line-2")),
      acc: rgb(css("--accent-ink")), src: rgb(css("--src")), col: rgb(css("--r-col")), star: rgb(css("--star")),
      bg2: rgb(css("--bg-2")), warn: rgb(css("--r-optics")), bad: light ? [190, 32, 32] : [255, 93, 93],
    };
  }
  colours();
  function resize() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    if (!r.width) return;
    canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
    // letterbox the 16:9 layout into whatever box the page gives the canvas
    const s = Math.min(canvas.width / W, canvas.height / H);
    view = { s, ox: (canvas.width - W * s) / 2, oy: (canvas.height - H * s) / 2, d };
    if (!raf) draw(performance.now());
  }
  new ResizeObserver(resize).observe(canvas);
  watch(canvas, (v) => { onScreen = v; loop(); });
  addEventListener("themechange", () => { colours(); if (!raf) draw(performance.now()); });

  function layout() {
    const res = R.res, t = res.target;
    const lanes = [0, 1, 2, 3].map((s, i) => {
      const p = t.positions.find((x) => x.season === s);
      const rows = R.walk.filter((w) => w.season === s), stack = {};
      const stars = p ? rows.filter((w) => Math.abs(w.cnum - p.col) <= 5).map((w) => {
        const k = (stack[w.cnum] = (stack[w.cnum] || 0) + 1);
        const off = (k % 2 ? -1 : 1) * (14 + Math.floor((k - 1) / 2) * 11) - 3;
        return { ...w, x: CX + (w.cnum - p.col) * STEP, y: LANES[i] + off };
      }) : [];
      return { s, i, y: LANES[i], p, stars };
    });
    const top = res.suspects.find((s) => (s.direction === "source" || s.direction === "unknown") && s.plausible) || null;
    const byKic = new Map();
    res.suspects.forEach((s) => { if (!byKic.has(s.kic)) byKic.set(s.kic, []); byKic.get(s.kic).push(s); });
    const kics = [...byKic.keys()].slice(0, 4);
    const sy = (i, n) => (n === 1 ? 440 : 150 + i * (470 / (n - 1)));
    const coords = Object.fromEntries(R.coords.map((c) => [c.kic, c]));
    const sus = kics.map((k, i) => {
      const sigs = byKic.get(k), ok = sigs.some((s) => s.plausible && s.direction !== "echo");
      const why = ok ? "" : sigs[0].direction === "echo" ? "echo: your dip is deeper" : "unlikely: depth ratio";
      return { kic: k, sigs, isTop: !!top && top.kic === k, ok, why, x: SX, y: sy(i, kics.length), c: coords[k] };
    });
    const ghosts = R.ruled.slice(0, 3).map((r, i) => ({ ...r, x: GX + 40, y: 770 + i * 44 }));
    const sky = R.sky.slice(0, 40).map((s) => {
      const pa = (bearing(t.ra, t.dec, s.ra, s.dec) * Math.PI) / 180, rr = 34 + 46 * clamp(s.sep / 300);
      return { ...s, x: TPOS.x - Math.sin(pa) * rr, y: TPOS.y - Math.cos(pa) * rr };
    });
    const maxSep = Math.max(150, ...sus.map((s) => (s.c ? sepDeg(t, s.c) * 3600 : 0)));
    const scale = 330 / (maxSep * 1.15);
    const proj = (ra, dec) => ({ x: 800 - (ra - t.ra) * Math.cos((t.dec * Math.PI) / 180) * 3600 * scale, y: 450 - (dec - t.dec) * 3600 * scale });
    L = { lanes, sus, ghosts, sky, top, proj, scale, reachT: prfReach(t.kepmag || 0), more: byKic.size - kics.length };
  }

  // ---- primitives, in layout units
  function qpt(a, b, bend, u) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, Ln = Math.hypot(dx, dy) || 1;
    const cx = mx - (dy / Ln) * bend, cy = my + (dx / Ln) * bend;
    return { x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * cx + u * u * b.x, y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * cy + u * u * b.y };
  }
  function edge(a, b, p, o = {}) {
    const { bend = 0, color = rgba(K.line2, 1), w = 1.4, alpha = 1, dash = null } = o;
    if (p <= 0 || alpha <= 0) return;
    g.save(); g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = w; if (dash) g.setLineDash(dash);
    g.beginPath(); for (let i = 0; i <= 24; i++) { const q = qpt(a, b, bend, (i / 24) * p); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }
    g.stroke(); g.restore();
  }
  function pulse(a, b, u, c, bend = 0, alpha = 1) {
    if (reduced || alpha <= 0) return;
    const q = qpt(a, b, bend, u); g.save(); g.globalAlpha = alpha;
    const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, 12); gr.addColorStop(0, rgba(c, 0.85)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, 12, 0, 7); g.fill(); g.restore();
  }
  function dot(p, r, c, alpha = 1, halo = false) {
    if (alpha <= 0) return; g.save(); g.globalAlpha = alpha;
    if (halo) { const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3); gr.addColorStop(0, rgba(c, K.light ? 0.22 : 0.35)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r * 3, 0, 7); g.fill(); }
    g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); g.restore();
  }
  function square(x, y, s, stroke, fill, alpha = 1, dash = null) {
    if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.strokeStyle = stroke; g.lineWidth = 1.4; if (dash) g.setLineDash(dash);
    g.fillStyle = fill; g.fillRect(x - s / 2, y - s / 2, s, s); g.strokeRect(x - s / 2, y - s / 2, s, s); g.restore();
  }
  function diamond(x, y, s, c, alpha = 1) {
    if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.fillStyle = rgba(c, 1); g.beginPath();
    g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath(); g.fill(); g.restore();
  }
  function text(s, x, y, o = {}) {
    const { size = 13, c = K.ink2, align = "left", alpha = 1, weight = 500 } = o;
    if (alpha <= 0) return; g.save(); g.globalAlpha = alpha; g.fillStyle = rgba(c, 1); g.textAlign = align; g.textBaseline = "middle";
    g.font = `${weight} ${size * 1.45}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    g.fillText(s, x, y); g.restore();
  }
  const hit = (x, y, r, html) => hits.push({ x, y, r, html });

  const STAGES = [
    "1 · IMAGED_ON: where your star landed on the detector, each season",
    "2 · NEXT: walk up to 5 columns each way along the detector",
    "3 · point.distance and the mirror box: the sky and optics routes",
    "4 · HAS_SIGNAL: same period and transit time, within 5σ?",
    "5 · the stars that can explain the dip, and the look-alikes ruled out",
  ];

  function draw(now) {
    const { s, ox, oy } = view;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(s, 0, 0, s, ox, oy);
    hits = [];
    if (!R || !L) return false;
    const t = reduced ? 99 : (now - built) / 1000;
    mapMode = reduced ? mapTarget : lerp(mapFrom, mapTarget, ease(seg(now - mapAt, 0, 700)));
    const m = ease(clamp(mapMode)), hw = 1 - m;
    const res = R.res, top = L.top;
    const stage = t < 1.4 ? 0 : t < 2.6 ? 1 : t < 3.4 ? 2 : t < 4.2 ? 3 : 4;
    if (stage !== lastStage) { lastStage = stage; onStage(stage); }

    if (m > 0) {
      for (const st of R.field) { const p = L.proj(st.ra, st.dec); dot(p, clamp(3.2 - (st.kepmag - 11) * 0.25, 0.8, 3.4), K.star, m * clamp(1.1 - (st.kepmag - 10) / 8, 0.15, 0.8)); }
      const tp = L.proj(res.target.ra, res.target.dec);
      g.save(); g.globalAlpha = m; g.strokeStyle = rgba(K.acc, 1); g.setLineDash([4, 5]); g.lineWidth = 1.4; g.beginPath(); g.arc(tp.x, tp.y, L.reachT * L.scale, 0, 7); g.stroke(); g.restore();
      text(`light-spread reach ${Math.round(L.reachT)}″`, tp.x + L.reachT * L.scale + 10, tp.y - 10, { c: K.acc, alpha: m, size: 12 });
      text("AROUND THE STAR · north up, east left · true positions", 40, 40, { c: K.ink3, alpha: m, size: 11.5 });
    }
    text(t > 6 ? "THE GRAPH WALK · one lane per observing season" : STAGES[stage], 40, 40, { c: t > 6 ? K.ink3 : K.acc, alpha: hw, size: 11.5 });

    const T = (() => { const sp = L.proj(res.target.ra, res.target.dec); return { x: lerp(TPOS.x, sp.x, m), y: lerp(TPOS.y, sp.y, m) }; })();

    // lanes: IMAGED_ON to this season's column, the NEXT chain, the stars on it
    L.lanes.forEach((ln) => {
      const t0 = 0.2 + ln.i * 0.3, a = hw * seg(t, t0, t0 + 0.5);
      if (!ln.p) {
        edge(T, { x: CX, y: ln.y }, seg(t, t0, t0 + 0.7), { bend: (ln.i - 1.5) * 20, color: rgba(K.bad, 1), dash: [3, 6], alpha: a * 0.7 });
        for (let d = -5; d <= 5; d++) square(CX + d * STEP, ln.y, 8, rgba(K.line2, 1), "transparent", a * 0.6, [2, 3]);
        text(`season ${ln.s} · no detector position · detector route not tested`, CX - 5 * STEP - 6, ln.y - 34, { c: K.bad, alpha: a, size: 12 });
        return;
      }
      const head = { x: CX, y: ln.y }, est = ln.p.estimated, pe = ease(seg(t, t0, t0 + 0.8));
      edge(T, head, pe, { bend: (ln.i - 1.5) * 20, color: rgba(K.col, 0.6), w: 1.6, alpha: hw, dash: est ? [5, 4] : null });
      if (pe >= 1) pulse(T, head, ((now / 1000) * 0.45 + ln.i * 0.25) % 1, K.col, (ln.i - 1.5) * 20, hw * 0.8);
      text(`season ${ln.s} · module ${ln.p.module} · column ${ln.p.col}${est ? ` · estimated from ${ln.p.n ?? "nearby"} neighbours` : ""}`, CX - 5 * STEP - 6, ln.y - 38, { c: est ? K.warn : K.ink2, alpha: a, size: 12 });
      hit(head.x, head.y, 10, `<b>(:Column {key: "${esc(ln.p.key ?? ln.p.module + "-" + ln.p.col)}"})</b><br>${est ? "estimated" : "measured"} position, season ${ln.s}<br>row ${ln.p.row}, output ${ln.p.output}`);
      const grow = seg(t, t0 + 0.7, t0 + 1.6);
      for (let d = -5; d <= 5; d++) {
        const ap = seg(grow * 5.5, Math.abs(d), Math.abs(d) + 1); if (ap <= 0) continue;
        const x = CX + d * STEP;
        if (d < 5) edge({ x, y: ln.y }, { x: x + STEP, y: ln.y }, seg(grow * 5.5, Math.abs(d) + 0.4, Math.abs(d) + 1), { color: rgba(K.col, 0.4), w: 1.2, alpha: hw });
        const used = ln.stars.some((st) => st.x === x);
        square(x, ln.y, d === 0 ? 12 : 8, rgba(K.col, used ? 0.95 : 0.4), d === 0 ? rgba(K.col, 0.3) : rgba(K.bg2, 1), hw * ap, est ? [3, 2] : null);
      }
      ln.stars.forEach((st, k) => {
        const ap = seg(t, t0 + 1.4 + k * 0.04, t0 + 1.8 + k * 0.04);
        const isSrc = top && st.kic === top.kic, isSus = L.sus.some((u) => u.kic === st.kic), passed = t > 3.8;
        const keep = isSus ? 1 : passed ? 0.3 : 1;
        edge({ x: st.x, y: ln.y }, st, ap, { color: rgba(K.line2, 1), w: 1, alpha: hw * keep });
        dot(st, isSrc && passed ? 4.6 : 3.2, isSrc && passed ? K.src : K.star, hw * ap * keep, isSrc && passed);
        for (let j = 0; j < Math.min(st.nsig, 3); j++) diamond(st.x + 9 + j * 7, st.y + (st.y < ln.y ? -6 : 6), 2.6, isSus && j === 0 && passed ? (isSrc ? K.src : K.ink2) : K.ink3, hw * seg(t, 2.8 + k * 0.02, 3.2 + k * 0.02) * keep);
        if (ap > 0.5 && hw > 0.5) hit(st.x, st.y, 7, `<b>(:Star {kic: ${st.kic}})</b><br>IMAGED_ON season ${st.season}: row ${st.row}, column ${st.cnum}<br>${st.hops} NEXT hop(s) from your star's column · ${st.nsig} signal(s)`);
      });
    });
    const firstLane = L.lanes.find((l) => l.p);
    if (hw > 0 && firstLane) text("NEXT · ±5 hops", CX + 5 * STEP + 16, firstLane.y, { c: K.ink3, alpha: hw * seg(t, 1.6, 2.2), size: 11 });

    // the clock test sweeps the reached stars
    if (t > 3.0 && t < 4.3 && hw > 0.5) {
      const x = lerp(CX - 6 * STEP, CX + 6 * STEP, seg(t, 3.0, 4.0)), a = 1 - seg(t, 4.0, 4.3);
      g.save(); g.globalAlpha = a * 0.7; const gr = g.createLinearGradient(x - 40, 0, x, 0); gr.addColorStop(0, rgba(K.acc, 0)); gr.addColorStop(1, rgba(K.acc, 0.3));
      g.fillStyle = gr; g.fillRect(x - 40, 150, 40, 620); g.fillStyle = rgba(K.acc, 1); g.fillRect(x, 150, 1.5, 620); g.restore();
      text("period and transit time within 5σ?", x + 10, 160, { c: K.acc, alpha: a, size: 12 });
    }

    // sky neighbours (the sky route) around the target
    const skyA = seg(t, 2.6, 3.2);
    L.sky.forEach((st) => {
      const sp = L.proj(st.ra, st.dec), p = { x: lerp(st.x, sp.x, m), y: lerp(st.y, sp.y, m) };
      if (L.sus.some((u) => u.kic === st.kic)) return;
      edge(T, p, skyA, { color: rgba(K.line2, 1), w: 0.8, alpha: 0.5 * (t > 3.8 ? 0.5 : 1) });
      dot(p, 2.4, K.star, skyA * (t > 3.8 ? 0.45 : 0.9));
      if (skyA > 0.5) hit(p.x, p.y, 6, `<b>(:Star {kic: ${st.kic}})</b><br>${n0(st.sep)}″ away, Kp ${st.kepmag?.toFixed(1)}<br>within light-spread reach: the sky route`);
    });
    if (L.more > 0) text(`+ ${L.more} more matching star${L.more > 1 ? "s" : ""} in the table below`, SX, 92, { c: K.ink3, alpha: hw * seg(t, 4.4, 5), size: 11, align: "center" });
    if (R.sky.length) text(`${R.sky.length} sky neighbour(s) within light-spread reach`, TPOS.x - 40, TPOS.y + 118, { c: K.ink3, alpha: skyA * hw, size: 11 });

    // suspects: stars with a matching signal, and the routes that reach them
    L.sus.forEach((u, i) => {
      const st = 4.0 + i * 0.15, a = seg(t, st, st + 0.5);
      const sp = u.c ? L.proj(u.c.ra, u.c.dec) : { x: u.x, y: u.y };
      const P = { x: lerp(u.x, sp.x, m), y: lerp(u.y, sp.y, m) };
      const c = u.isTop ? K.src : u.ok ? K.ink : K.ink3;
      u.sigs[0].routes.forEach((r) => {
        if (r.via !== "column" || hw <= 0) return;
        const from = L.lanes[r.season]?.stars.find((x) => x.kic === u.kic);
        if (!from) return;
        const cp = ease(seg(t, st + r.season * 0.12, st + 0.9 + r.season * 0.12));
        edge(from, P, cp, { bend: (1.5 - r.season) * 16, color: rgba(c, u.isTop ? 0.75 : 0.35), w: u.isTop ? 1.7 : 1, alpha: hw });
        if (cp >= 1 && u.isTop) pulse(from, P, ((now / 1000) * 0.4 + r.season * 0.25) % 1, K.src, (1.5 - r.season) * 16, hw);
      });
      const viaSky = u.sigs[0].routes.some((r) => r.via === "sky"), viaMirror = u.sigs[0].routes.some((r) => r.via === "mirror");
      if (viaSky || viaMirror || m > 0) {
        const cp = ease(seg(t, st, st + 0.9));
        edge(T, P, Math.max(cp, m), { bend: hw * -60, color: rgba(c, u.isTop ? 0.8 : 0.4), w: u.isTop ? 1.8 : 1, dash: viaMirror && !viaSky ? [6, 5] : m > 0.5 ? [3, 6] : null });
        const mid = qpt(T, P, hw * -60, 0.5);
        // on the walk the edge crosses the lanes, so its distance goes under the node; on the sky map it labels the edge
        text(`${viaSky ? "sky · " : viaMirror ? "optics · " : ""}${n0(u.sigs[0].sep)}″`, mid.x, mid.y - 14, { c: K.ink2, alpha: a * m, size: 12, align: "center" });
        if (cp >= 1 && u.isTop && viaSky) pulse(T, P, ((now / 1000) * 0.35) % 1, K.src, hw * -60, 1);
      }
      dot(P, u.isTop ? 12 : 8, c, a, u.isTop);
      text(`KIC ${u.kic}`, P.x, P.y + (u.isTop ? 30 : 24), { c, alpha: a, align: "center", size: 13 });
      text(`${MECH_WORDS[u.sigs[0].mechanism] || "route"} · ${n0(u.sigs[0].sep)}″ away`, P.x, P.y + (u.isTop ? 50 : 42), { c: K.ink3, alpha: a * hw, align: "center", size: 10.5 });
      if (!u.ok) text(`✕ ${u.why}`, P.x, P.y + 60, { c: K.bad, alpha: a * hw, align: "center", size: 11 });
      hit(P.x, P.y, 14, `<b>(:Star {kic: ${u.kic}})</b><br>${u.sigs.length} matching signal(s) · ${n0(u.sigs[0].sep)}″ away<br>route: ${MECH_WORDS[u.sigs[0].mechanism] || u.sigs[0].mechanism}${u.ok ? "" : " · " + u.why}`);
      u.sigs.slice(0, 2).forEach((sg, j) => {
        const G = { x: P.x + 160 * hw + 120 * m, y: P.y + (j - (Math.min(u.sigs.length, 2) - 1) / 2) * 34 };
        const ga = seg(t, st + 0.7, st + 1.1);
        edge(P, G, ga, { color: rgba(c, 0.7), w: 1.3 });
        diamond(G.x, G.y, u.isTop && j === 0 ? 9 : 6, sg.plausible && sg.direction !== "echo" && u.isTop ? K.src : K.ink3, ga);
        text(sg.signal, G.x + 15, G.y - 8, { c: K.ink, alpha: ga, size: 12 });
        text(`${sg.src} · period ${sg.psig}σ · time ${sg.tsig === null ? "—" : sg.tsig + "σ"}`, G.x + 15, G.y + 10, { c: K.ink3, alpha: ga, size: 10.5 });
        hit(G.x, G.y, 10, `<b>(:Signal {id: "${esc(sg.signal)}"})</b><br>period ${sg.period} d · depth ${n0(sg.depth * 1e6)} ppm<br>${sg.ratio} · period ${sg.psig}σ · transit time ${sg.tsig === null ? "not tested" : sg.tsig + "σ"}`);
      });
    });

    // look-alikes ruled out: a cut stub and the reason
    L.ghosts.forEach((r, i) => {
      const a = seg(t, 4.8 + i * 0.15, 5.3 + i * 0.15) * hw;
      edge({ x: r.x - 70, y: r.y }, r, 1, { color: rgba(K.bad, 1), dash: [4, 5], alpha: a * 0.8 });
      text("✕", r.x - 36, r.y, { c: K.bad, alpha: a, align: "center", size: 13, weight: 700 });
      if (i === 0) text("LOOK-ALIKES RULED OUT", r.x - 70, r.y - 32, { c: K.ink3, alpha: a, size: 10.5 });
      diamond(r.x, r.y, 6, K.ink3, a);
      text(r.signal, r.x + 14, r.y - 8, { c: K.ink2, alpha: a, size: 12 });
      text(`✕ ${r.why} · ${n0(r.sep)}″`, r.x + 14, r.y + 10, { c: K.bad, alpha: a, size: 10.5 });
      if (a > 0.5) hit(r.x, r.y, 10, `<b>(:Signal {id: "${esc(r.signal)}"})</b> on KIC ${r.kic}<br>same period within 10σ, not named:<br>${esc(r.why)}`);
    });

    // the target
    dot(T, 13, K.ink, seg(t, 0, 0.3), true);
    text(res.kic ? `KIC ${res.kic}` : "your star", T.x, T.y + 32, { c: K.ink, align: "center", size: 13 });
    text(res.target.catalogued ? ":Star · catalogued" : res.target.positions.length ? ":Star · placed from neighbours" : ":Star · not on Kepler's detector", T.x, T.y + 52, { c: K.ink3, align: "center", size: 10.5, alpha: hw });
    hit(T.x, T.y, 16, `<b>(:Star${res.kic ? ` {kic: ${res.kic}}` : ""})</b><br>RA ${(+res.target.ra).toFixed(5)}, Dec ${(+res.target.dec).toFixed(5)}${res.target.kepmag ? `, Kp ${res.target.kepmag}` : ""}<br>${res.target.positions.length} of 4 seasons placed`);
    // keep animating while the walk builds, the map tweens, or pulses run
    return !reduced;
  }

  function loop() {
    const want = active && onScreen && R && !reduced;
    if (want && !raf) { const step = (now) => { raf = draw(now) ? requestAnimationFrame(step) : 0; }; raf = requestAnimationFrame(step); }
    else if (!want && raf) { cancelAnimationFrame(raf); raf = 0; if (active) draw(performance.now()); }
    else if (!want && active) draw(performance.now());
  }

  // hover: node properties, as Relate returned them
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect(), d = view.d || 1;
    const x = ((e.clientX - r.left) * d - view.ox) / view.s, y = ((e.clientY - r.top) * d - view.oy) / view.s;
    const h = hits.find((n) => Math.hypot(n.x - x, n.y - y) < n.r + 4);
    if (!h) { tip.classList.remove("on"); canvas.style.cursor = ""; return; }
    tip.innerHTML = h.html; tip.classList.add("on"); canvas.style.cursor = "help";
    tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - 300)}px`;
    tip.style.top = `${Math.min(e.clientY - r.top + 14, r.height - 90)}px`;
  });
  canvas.addEventListener("pointerleave", () => tip.classList.remove("on"));

  return {
    show(result) { R = result; layout(); built = performance.now(); mapTarget = mapFrom = mapMode = 0; lastStage = -1; loop(); },
    clear() { R = null; L = null; loop(); draw(0); },
    replay() { if (!R) return; built = performance.now(); lastStage = -1; loop(); },
    setMap(sky) { mapFrom = mapMode; mapAt = performance.now(); mapTarget = sky ? 1 : 0; loop(); },
    setActive(on) { active = on; if (on) resize(); loop(); },
    get result() { return R; },
    // for tests: the nodes currently drawn, by kind
    nodes() { return hits.map((h) => h.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()); },
  };
}
