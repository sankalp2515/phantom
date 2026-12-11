// The product: Phantom's vetting engine running on Relate WASM in a worker.
// Same Cypher as the CLI and the MCP server (see ../queries.js, generated from the Python package).
import * as Q from "../queries.js";
import { prfReach } from "../phantom.js";
import { css, fit, fmt, highlight, reduced } from "./site.js";
import { loadReport, renderEvidence, coverage, topSource, nextChecks, bearing, command } from "./evidence.js";
import { mountWalk } from "./walk.js";
import { mountTessMap } from "./tessmap.js";

const VERDICT = {
  "contamination suspected": { cls: "contam", say: "Contamination suspected" },
  "no known conflict detected": { cls: "clear", say: "No known conflict detected" },
  "insufficient evidence": { cls: "insuff", say: "Insufficient evidence" },
  "conflicting evidence": { cls: "conflict", say: "Conflicting evidence" },
  "known signal": { cls: "known", say: "Known signal" },
  "eclipsing binary at this position": { cls: "contam", say: "Eclipsing binary at this position" },
  "same signal as another TOI": { cls: "conflict", say: "Same signal as another TOI" },
};
const MECH = {
  "Direct-PRF": { v: "--r-sky", name: "Sky", words: "its light spreads across the sky onto your star" },
  "Col-Anomaly": { v: "--r-col", name: "Detector column", words: "it sits on the same CCD column, and charge bleeds along that column" },
  "Cross-Talk": { v: "--r-xtalk", name: "Readout cross-talk", words: "the electronics reading its output leak into the output that reads your star" },
  "Reflection": { v: "--r-optics", name: "Optics", words: "its light reflects off the optics onto the mirrored side of the field" },
};
// `report` names the file `phantom report` wrote for exactly these inputs (web/data/reports/)
const EXAMPLES = {
  koi3132: { mode: "known", f: { signal: "KOI-3132.01" }, report: "koi3132",
    evidence: { href: "case.html", label: "Archival evidence: the light curves, pixels and NASA's records for KOI-3132.01",
      done: "Check 2 is done (our analysis of the archived Kepler light curves, not a NASA disposition): folded on the binary's period, KOI-3132.01's light curve is a scaled copy of KIC 9541127's around the whole orbit. The binary's curve fits with χ² 25.6 against 106.9 for a planet; three unrelated control stars show nothing. Check 1, the difference image, is still open." } },
  column: { mode: "known", f: { signal: "002711606-01" }, report: "column" },
  astra: { mode: "new", f: { kic: 5689121, period: 13.769448, epoch: 797.245431, depth: 2348, ra: 285.907827, dec: 40.941988, kepmag: 16.332 }, report: "astra" },
  outfield: { mode: "new", f: { period: 7, ra: 10, dec: -30 }, report: "outfield" },
  periodonly: { mode: "new", f: { kic: 9541295, period: 0.536650319 }, report: "periodonly",
    evidence: { href: "case.html", label: "Archival evidence for this source: the KOI-3132.01 case" } },
  rrlyr: { mode: "family", f: { source: 7198959 } },
  kepler10: { mode: "known", f: { signal: "KOI-72.01" }, report: "kepler10" },
  toi3063: { mode: "tess", f: { toi: "TOI-3063.01" } },
  toi4870: { mode: "tess", f: { toi: "TOI-4870.01" } },
  toi3142: { mode: "tess", f: { toi: "TOI-3142.01" } },
  toi1832: { mode: "tess", f: { toi: "TOI-1832.01" } },
  toi3064: { mode: "tess", f: { toi: "TOI-3064.01" } },
  toi700: { mode: "tess", f: { toi: "TOI-700.01" } },
};
const CAVEAT = "Only stars with a catalogued signal can be named, so this rules out known sources, not every source. A pixel-level check (centroid or difference image) comes next.";
const STAGES = ["modules", "outputs", "detector columns", "column links", "stars", "detector positions", "signals"];
const STAGE_WORDS = {
  "modules": "Kepler's 21 CCD modules", "outputs": "84 readout outputs", "detector columns": "detector columns",
  "column links": "links between neighbouring columns", "stars": "stars", "detector positions": "where each star landed, each season",
  "signals": "catalogued signals",
};
const RA0 = Q.PHYSICS.RA_CENT_DEG, DEC0 = Q.PHYSICS.DEC_CENT;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const arcsec = (x) => (x >= 120 ? `${fmt.format(Math.round(x))}″` : `${x.toFixed(0)}″`);
const num = (v) => (v === "" || v === undefined || v === null ? null : Number(v));

export function mountApp(root, { autostart = true } = {}) {
  const $ = (s) => root.querySelector(s);
  let worker = null, seq = 0, readyState = "idle", queued = null;
  const pending = new Map();
  const ask = (msg) => new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej }); worker.postMessage({ ...msg, id });
  });

  const isTess = (q) => typeof q === "string" ? EXAMPLES[q]?.mode === "tess" : !!(q && (q.toi || q.tperiod));
  function start(tessFirst = false) {
    if (worker) return;
    readyState = "loading";
    root.classList.add("loading");
    $("[data-status]").textContent = "Starting Relate (WebAssembly)";
    $("[data-step]").textContent = "Starting Relate…";
    worker = new Worker(new URL("../worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") return progress(m);
      if (m.type === "ready") return ready(m);
      if (m.type === "error") { $("[data-status]").textContent = "Relate failed to start: " + m.error + ". Reload the page to try again."; $("[data-step]").textContent = m.error; return; }
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id);
      m.error ? p.rej(new Error(m.error)) : p.res({ result: m.result, ms: m.ms });
    };
    worker.postMessage({ type: "open", tessFirst });
  }

  function progress(m) {
    if (/^tess|^TESS/.test(m.label)) return tessProgress(m);
    if (m.label === "download") {
      const mb = (x) => (x / 1048576).toFixed(1);
      $("[data-bar]").style.transform = `scaleX(${(0.15 * (m.total ? m.done / m.total : 0.5)).toFixed(3)})`;
      $("[data-step]").textContent = m.total ? `Downloading the graph snapshot: ${mb(m.done)} of ${mb(m.total)} MB` : `Downloading the graph snapshot: ${mb(m.done)} MB`;
      $("[data-status]").textContent = "Building Kepler's detector graph in this browser";
      return;
    }
    const i = STAGES.indexOf(m.label);
    const frac = i < 0 ? 0.15 : 0.15 + 0.85 * (i + m.done / m.total) / STAGES.length;
    $("[data-bar]").style.transform = `scaleX(${frac.toFixed(3)})`;
    if (STAGE_WORDS[m.label]) $("[data-step]").textContent = `${fmt.format(m.done)} of ${fmt.format(m.total)} ${STAGE_WORDS[m.label]}`;
  }
  async function ready(m) {
    readyState = "ready";
    const c = m.counts;
    $("[data-status]").innerHTML = `<b>${fmt.format(c.stars)}</b> stars · <b>${fmt.format(c.signals)}</b> signals · <b>${fmt.format(c.columns)}</b> columns · `
      + (m.storage === "OPFS" ? "saved in this browser" : "in memory")
      + (m.loaded ? ` · built in ${(m.ms / 1000).toFixed(1)} s` : " · opened from cache");
    root.querySelectorAll("[data-go]").forEach((b) => { b.disabled = false; });
    const { result } = await ask({ type: "sky" });
    SKY.stars = result;
    drawSky();
    root.classList.remove("loading");
    root.classList.add("ready");
    ask({ type: "totals" }).then(({ result }) => { TOT = result; setK("nodes", fmt.format(TOT.nodes)); }).catch(() => {});
    if (queued) { const q = queued; queued = null; typeof q === "string" ? runExample(q) : runCustom(q); }
  }

  // ---------- sky ----------
  const SKY = { stars: [], overlay: null };
  function project(ra, dec) {
    const r = Math.PI / 180, d = dec * r, d0 = DEC0 * r, dr = (ra - RA0) * r;
    const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(dr);
    return [-(Math.cos(d) * Math.sin(dr)) / cosc / r, (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(dr)) / cosc / r];
  }
  // The star layer is rendered once per size, theme and dim state; a frame only composites it and the routes.
  const skyCv = $("canvas.app-sky"), base = document.createElement("canvas");
  let SZ = null, K = null, revealT0 = 0, revealRaf = 0;
  const ease = (x) => 1 - Math.pow(1 - x, 4);
  const colours = () => { K = { star: css("--star"), ink: css("--ink"), src: css("--src"), mech: Object.fromEntries(Object.entries(MECH).map(([k, m]) => [k, css(m.v)])) }; };
  colours();
  function renderBase() {
    SZ = fit(skyCv);
    const { w, h } = SZ, d = Math.min(2, window.devicePixelRatio || 1);
    base.width = Math.max(1, Math.round(w * d)); base.height = Math.max(1, Math.round(h * d));
    const b = base.getContext("2d"); b.setTransform(d, 0, 0, d, 0, 0);
    const s = Math.min(w, h) / (2 * 8.2), dim = SKY.overlay ? 0.55 : 1;
    for (const st of SKY.stars) {
      const [x, y] = project(st.ra, st.dec);
      const a = Math.max(0.12, Math.min(0.8, (17 - (st.m || 15)) / 8)) * dim;
      const z = st.m && st.m < 11 ? 1.7 : 1.05;
      b.fillStyle = `rgba(${K.star},${a})`; b.fillRect(w / 2 + x * s, h / 2 - y * s, z, z);
    }
  }
  // elapsed: ms since the result arrived (Infinity = finished state). Returns true while still drawing in.
  function drawSky(elapsed = Infinity) {
    if (!SZ) renderBase();
    const { g, w, h } = SZ;
    const s = Math.min(w, h) / (2 * 8.2);
    const X = (ra, dec) => { const [x, y] = project(ra, dec); return [w / 2 + x * s, h / 2 - y * s]; };
    const pr = (i) => (elapsed === Infinity ? 1 : ease(Math.max(0, Math.min(1, (elapsed - i * 40) / 450))));
    const along = (ax, ay, bx, by, p) => [ax + (bx - ax) * p, ay + (by - ay) * p];
    g.clearRect(0, 0, w, h);
    g.drawImage(base, 0, 0, w, h);
    const o = SKY.overlay, legend = [];
    let more = false;
    if (o && o.kind === "vet") {
      const [tx, ty] = X(o.target.ra, o.target.dec);
      const list = o.suspects.slice(0, 12);
      // draw the lead route last so it sits on top, but time it first
      list.map((su, i) => [su, i]).reverse().forEach(([su, i]) => {
        const p = pr(i); if (p < 1) more = true; if (p <= 0) return;
        const [sx, sy] = X(su.ra, su.dec), c = K.mech[su.mechanism];
        g.strokeStyle = c; g.globalAlpha = i === 0 ? 1 : 0.4; g.lineWidth = i === 0 ? 2 : 1;
        g.beginPath(); g.moveTo(sx, sy);
        if (su.mechanism === "Reflection") {
          const [cx, cy] = X(RA0, DEC0); g.setLineDash([5, 5]);
          if (p <= 0.5) g.lineTo(...along(sx, sy, cx, cy, p * 2)); else { g.lineTo(cx, cy); g.lineTo(...along(cx, cy, tx, ty, (p - 0.5) * 2)); }
        } else g.lineTo(...along(sx, sy, tx, ty, p));
        g.stroke(); g.setLineDash([]);
        g.fillStyle = i === 0 ? K.src : c; g.beginPath(); g.arc(sx, sy, i === 0 ? 5 : 2.6, 0, 7); g.fill();
        g.globalAlpha = 1;
      });
      g.strokeStyle = K.ink; g.lineWidth = 1.8; g.beginPath(); g.arc(tx, ty, 9, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(tx - 16, ty); g.lineTo(tx - 11, ty); g.moveTo(tx + 11, ty); g.lineTo(tx + 16, ty);
      g.moveTo(tx, ty - 16); g.lineTo(tx, ty - 11); g.moveTo(tx, ty + 11); g.lineTo(tx, ty + 16); g.stroke();
      legend.push(`<span><i class="ring"></i>your star</span>`);
      if (o.suspects.length) legend.push(`<span><i style="--c:var(--src)"></i>likely source</span>`);
      for (const m of new Set(list.map((x) => x.mechanism))) legend.push(`<span><i class="ln" style="--c:var(${MECH[m].v})"></i>${MECH[m].name}</span>`);
    } else if (o && o.kind === "family") {
      const [sx, sy] = X(o.src.ra, o.src.dec);
      const p = pr(0); if (p < 1) more = true;   // the echoes fan out together
      for (const e of o.echoes) {
        const [ex, ey] = X(e.ra, e.dec), c = K.mech[e.mechanism];
        g.strokeStyle = c; g.globalAlpha = 0.35; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(...along(sx, sy, ex, ey, p)); g.stroke(); g.globalAlpha = 1;
        if (p >= 1) { g.fillStyle = c; g.fillRect(ex - 1.5, ey - 1.5, 3, 3); }
      }
      g.fillStyle = K.src; g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fill();
      legend.push(`<span><i style="--c:var(--src)"></i>source star</span>`);
      for (const m of new Set(o.echoes.map((e) => e.mechanism))) legend.push(`<span><i class="ln" style="--c:var(${MECH[m].v})"></i>echo · ${MECH[m].name}</span>`);
    } else {
      legend.push(`<span>${fmt.format(SKY.stars.length)} Kepler stars with a catalogued signal</span>`);
    }
    const html = legend.join("");
    if ($("[data-legend]").innerHTML !== html) $("[data-legend]").innerHTML = html;
    return more;
  }
  // a new result: re-render the dimmed star layer, then draw the routes in
  function revealSky() {
    renderBase();
    cancelAnimationFrame(revealRaf);
    if (reduced) { drawSky(); return; }
    revealT0 = performance.now();
    const step = (now) => { revealRaf = drawSky(now - revealT0) ? requestAnimationFrame(step) : 0; };
    revealRaf = requestAnimationFrame(step);
  }
  new ResizeObserver(() => { if (!SKY.stars.length) return; renderBase(); if (!revealRaf) drawSky(); }).observe(skyCv);
  addEventListener("themechange", () => { colours(); if (!SKY.stars.length) return; renderBase(); if (!revealRaf) drawSky(); });

  // ---------- graph walk ----------
  let TOT = null, view = "walk", walkSeq = 0;
  const field = $(".field"), walkCv = $("canvas.app-walk"), viewbar = $("[data-viewbar]"), funnel = $("[data-funnel]");
  const walkView = mountWalk({ canvas: walkCv, tip: $("[data-walk-tip]") });
  const tessCv = $("canvas.app-tess"), tessMap = mountTessMap({ canvas: tessCv, tip: $("[data-walk-tip]") });
  const FUNNEL = {
    kepler: ["nodes in the graph", "stars reached by a route", "signals on those stars", "same period and timing", "plausible sources"],
    tess: ["nodes in the TESS graph", "stars within 3′", "signals on those stars", "same period and timing", "plausible sources"],
  };
  const funnelWords = (kind) => funnel.querySelectorAll("li:not(.ms) span").forEach((el, i) => { el.textContent = FUNNEL[kind][i]; });
  const setK = (k, v) => { const el = funnel.querySelector(`[data-k="${k}"]`); if (el) el.textContent = v; };
  function setView(v) {
    field.dataset.view = v;
    viewbar.dataset.kind = v === "tess" ? "tess" : "kepler";
    tessCv.hidden = v !== "tess";
    tessMap.setActive(v === "tess");
    walkCv.hidden = v === "sky" || v === "tess";
    viewbar.querySelectorAll("[data-view-btn]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.viewBtn === v)));
    walkView.setActive(v === "walk" || v === "local");
    walkView.setMap(v === "local");
    if (v === "sky" && SKY.stars.length) { renderBase(); if (!revealRaf) drawSky(); }
  }
  viewbar.querySelectorAll("[data-view-btn]").forEach((b) => b.addEventListener("click", () => { view = b.dataset.viewBtn; setView(view); }));
  $("[data-replay]").addEventListener("click", () => (field.dataset.view === "tess" ? tessMap.replay() : walkView.replay()));
  // the walk runs after the verdict is on screen: a second, read-only round trip to the worker
  async function showWalk(msg) {
    const my = ++walkSeq;
    viewbar.hidden = false;
    viewbar.querySelectorAll("[data-view-btn]").forEach((b) => { b.disabled = false; });
    let w;
    try { w = (await ask({ ...msg, type: "walk" })).result; } catch (e) { return; }
    if (my !== walkSeq) return;   // a newer check started meanwhile
    funnelWords("kepler");
    walkView.show(w);
    // machine-readable summary of what was drawn, for tests and assistive tech
    walkCv.dataset.ruled = w.ruled.map((r) => r.signal).join(" ");
    walkCv.dataset.suspects = [...new Set(w.res.suspects.map((x) => x.kic))].join(" ");
    walkCv.dataset.lanes = w.res.target.positions.map((p) => p.season).sort().join(" ");
    walkCv.setAttribute("aria-label", `The graph walk for ${w.res.signal || (w.res.kic ? "KIC " + w.res.kic : "your star")}: ${w.reached} stars reached by a route, ${w.signals} signals on them, ${w.res.suspects.length} with the same period and timing, ${w.ruled.length} look-alikes ruled out.`);
    setView(view);
    const srcs = new Set(w.res.suspects.filter((x) => x.plausible && x.direction !== "echo").map((x) => x.kic)).size;
    if (TOT) setK("nodes", fmt.format(TOT.nodes));
    setK("reached", fmt.format(w.reached)); setK("signals", fmt.format(w.signals));
    setK("matches", fmt.format(w.res.suspects.length)); setK("sources", fmt.format(srcs));
    setK("ms", `walk, sky and look-alike queries: ${w.ms.all - w.ms.vet} ms`);
    funnel.querySelector(".end").classList.toggle("hit", srcs > 0);
    funnel.hidden = false;
  }
  function noWalk() {
    walkSeq++;
    walkView.clear();
    funnel.hidden = true;
    viewbar.hidden = false;
    viewbar.querySelectorAll("[data-view-btn]").forEach((b) => { b.disabled = b.dataset.viewBtn !== "sky"; });
    setView("sky");
  }

  // ---------- form ----------
  let mode = "new";
  const tabs = [...root.querySelectorAll("[role=tab]")];
  tabs.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  root.querySelector("[role=tablist]").addEventListener("keydown", (e) => {
    const i = tabs.findIndex((t) => t.dataset.mode === mode);
    const k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (k) { const n = tabs[(i + k + tabs.length) % tabs.length]; setMode(n.dataset.mode); n.focus(); }
  });
  function setMode(m) {
    mode = m;
    root.classList.toggle("tess-mode", m === "tess");   // the TESS tab has its own store; Kepler's build overlay stays out of its way
    tabs.forEach((b) => { const on = b.dataset.mode === m; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    root.querySelectorAll(".mode").forEach((d) => { d.hidden = d.dataset.mode !== m; });
    root.querySelectorAll(".examples[data-set]").forEach((d) => { d.hidden = (d.dataset.set === "tess") !== (m === "tess"); });
  }
  const form = $("form.ask");
  let example = null, lastArgs0 = null;   // the worked example being shown, if any
  form.addEventListener("submit", (e) => { e.preventDefault(); example = null; root.querySelectorAll("[data-ex]").forEach((b) => b.setAttribute("aria-pressed", "false")); check(); });
  root.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => runExample(b.dataset.ex)));
  function runExample(name) {
    if (readyState !== "ready") {
      // TESS answers come from their own store: ask now, while the Kepler graph keeps building
      if (isTess(name)) start(true); else { queued = name; start(); return; }
    }
    const ex = EXAMPLES[name];
    example = ex;
    root.querySelectorAll("[data-ex]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ex === name)));
    setMode(ex.mode);
    for (const el of form.querySelectorAll("input")) el.value = "";
    for (const [k, v] of Object.entries(ex.f)) form.elements[k].value = v;
    form.querySelectorAll(".more").forEach((d) => { d.open = ex.f.ra !== undefined; });
    check();
  }

  // a shared link with your own inputs: ?signal=… or ?kic=…&period=…&epoch=…
  function runCustom(q) {
    if (readyState !== "ready") {
      if (isTess(q)) start(true); else { queued = q; start(); return; }
    }
    example = null;
    root.querySelectorAll("[data-ex]").forEach((b) => b.setAttribute("aria-pressed", "false"));
    setMode(q.signal ? "known" : q.source ? "family" : q.toi || q.tperiod ? "tess" : "new");
    for (const el of form.querySelectorAll("input")) el.value = "";
    for (const [k, v] of Object.entries(q)) if (form.elements[k]) form.elements[k].value = v;
    form.querySelectorAll(".more").forEach((d) => { d.open = q.ra !== undefined || q.tra !== undefined; });
    check();
  }
  function syncURL(name) {
    if (root.dataset.deeplink === "off") return;
    const u = new URL(location.href); u.search = "";
    if (name) u.searchParams.set("ex", name);
    else if (mode === "known") u.searchParams.set("signal", form.elements.signal.value.trim());
    else if (mode === "family") u.searchParams.set("source", form.elements.source.value.trim());
    else if (mode === "tess") {
      if (form.elements.toi.value.trim()) u.searchParams.set("toi", form.elements.toi.value.trim());
      else for (const k of ["tra", "tdec", "tmag", "tperiod", "tepoch", "tdepth"]) { const v = form.elements[k].value.trim(); if (v) u.searchParams.set(k, v); }
    }
    else for (const k of ["kic", "period", "epoch", "depth", "ra", "dec", "kepmag"]) { const v = form.elements[k].value.trim(); if (v) u.searchParams.set(k, v); }
    history.replaceState(null, "", u);
  }

  async function check() {
    const f = form.elements, go = $("[data-go]");
    go.disabled = true; root.classList.add("busy");
    try {
      if (mode === "tess") {
        const toi = f.toi.value.trim();
        let msg;
        if (toi) msg = { type: "tess", toi };
        else {
          const t = { ra: num(f.tra.value), dec: num(f.tdec.value), period: num(f.tperiod.value), epoch: num(f.tepoch.value),
            depth: num(f.tdepth.value) === null ? null : num(f.tdepth.value) / 1e6, tmag: num(f.tmag.value) };
          if (t.period === null && t.ra === null) throw new Error("Enter a TOI, such as TOI-3063.01, or a position with a period.");
          if (t.period === null || !(t.period > 0)) throw new Error("A period in days is needed.");
          if (t.ra === null || t.dec === null) throw new Error("Give both RA and Dec in degrees.");
          if (t.epoch !== null && t.epoch < 2400000) throw new Error("Give the epoch as a full BJD, such as 2459000.5 (TESS BTJD + 2457000).");
          msg = { type: "tess", args: t };
        }
        tessWaiting();
        const { result } = await ask(msg);
        showTess(result);
      } else if (mode === "family") {
        const kic = num(f.source.value);
        if (!kic) throw new Error("Enter a source KIC number.");
        const { result, ms } = await ask({ type: "family", kic });
        showFamily(result, ms);
        noWalk();
      } else {
        let msg;
        if (mode === "known") {
          if (!f.signal.value.trim()) throw new Error("Enter a signal id, such as KOI-3132.01 or 002711606-01.");
          msg = { type: "vetSignal", signalId: f.signal.value.trim() };
          lastArgs0 = { signal: f.signal.value.trim() };
        } else {
          const epoch = num(f.epoch.value);
          msg = { type: "vet", args: {
            kic: num(f.kic.value), period: num(f.period.value), epoch: epoch === null ? null : epoch - 67.0,
            depth: num(f.depth.value) === null ? null : num(f.depth.value) / 1e6,
            ra: num(f.ra.value), dec: num(f.dec.value), kepmag: num(f.kepmag.value) } };
          if (msg.args.period === null) throw new Error("A period in days is needed.");
          if (msg.args.kic === null && msg.args.ra === null) throw new Error("Enter a KIC number, or RA and Dec for a star outside the catalogue.");
          lastArgs0 = { kic: msg.args.kic, period: msg.args.period, epochInput: epoch, depthPpm: num(f.depth.value), ra: msg.args.ra, dec: msg.args.dec, kepmag: msg.args.kepmag };
        }
        const { result, ms } = await ask(msg);
        const walking = showWalk(msg);
        await showVet(result, ms);
        await walking;
      }
    } catch (err) {
      show();
      $("[data-verdict]").className = "verdict err";
      showBench("none");
      $("[data-verdict]").innerHTML = `<div class="state">Could not check</div><p class="why">${esc(err.message)}</p>`
        + (/^(Enter|A period|Give|No |KIC|period|epoch)/.test(err.message) ? "" : `<p><button type="button" class="btn" data-retry>Try again</button></p>`);
      $("[data-retry]")?.addEventListener("click", () => check());
      $("[data-route]").innerHTML = ""; $("[data-suspects]").innerHTML = ""; $("[data-evidence]").hidden = true;
      walkSeq++; walkView.clear(); tessMap.clear(); funnel.hidden = true; viewbar.hidden = true; setView("sky");
    } finally {
      go.disabled = false; root.classList.remove("busy");
      syncURL(Object.keys(EXAMPLES).find((k) => EXAMPLES[k] === example) || null);
    }
  }
  function show() {
    const a = $("[data-answer]"), v = $("[data-verdict]");
    a.hidden = false; v.hidden = false;
    for (const el of [a, v]) { el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
    const top = $(".view").getBoundingClientRect().top;
    if (top < 60 || top > innerHeight * 0.6) $(".view").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  // ---------- vet answer ----------
  // The observer's decision, next to the verdict; the full checks are in the evidence report below.
  function keplerDecision(r) {
    const top = r.verdict === "contamination suspected" ? topSource(r) : null;
    return top ? `<p class="decide"><b>Before you book telescope time:</b> check the target's pixels at KIC ${top.kic}'s eclipse times. The full checks are in the report below.</p>` : "";
  }
  // Public records behind the answer, so every catalogue fact can be checked at its source.
  const NEA = (id) => `https://exoplanetarchive.ipac.caltech.edu/overview/${encodeURIComponent(id)}`;
  function keplerRecords(r) {
    if (!r.kic) return "";
    const top = r.verdict === "contamination suspected" ? topSource(r) : null;
    const links = [`<a href="${NEA("KIC " + r.kic)}" target="_blank" rel="noopener">KIC ${r.kic}</a>`];
    if (top) links.push(`<a href="${NEA("KIC " + top.kic)}" target="_blank" rel="noopener">KIC ${top.kic}</a>`);
    return `<p class="records">Records at the NASA Exoplanet Archive: ${links.join(" · ")}. Periods, transit times and detector positions come from Kepler DR25; separations, routes and timing residuals are calculated by Phantom.</p>`;
  }
  // One retrospective comparison under the graph walk: what the detector graph adds over timing alone.
  let BENCH = null;
  function showBench(kind) {
    const el = $("[data-bench]");
    if (!el) return;   // the home page embeds the app without it
    if (kind !== "kepler") { el.hidden = true; return; }
    const fill = (e) => {
      const G = e.arms["G graph"]["clean (DR25 flag 0)"], T = e.arms["T timing only, no geometry"]["clean (DR25 flag 0)"];
      el.innerHTML = `<b>Retrospective check, ${fmt.format(G.n)} DR25 cases with a published source:</b> matching period and timing alone leaves `
        + `<b>${T.mean_candidate_stars}</b> candidate stars per signal; walking the detector graph leaves <b>${G.mean_candidate_stars}</b> and names the published source first in ${fmt.format(G.hit1)}. `
        + `<a href="method.html">How this was measured</a>`;
      el.hidden = false;
    };
    if (BENCH) return fill(BENCH);
    fetch("data/eval.json").then((x) => x.json()).then((e) => { BENCH = e; fill(e); }).catch(() => { el.hidden = true; });
  }

  async function showVet(r, ms) {
    show();
    const v = VERDICT[r.verdict] || { cls: "", say: r.verdict };
    const t = r.target;
    const where = t.catalogued ? "catalogued Kepler star"
      : t.positions.length ? `detector position estimated from neighbours (${t.positions.length} seasons)`
      : "no detector position";
    $("[data-verdict]").className = `verdict ${v.cls}`;
    $("[data-verdict]").innerHTML = `<div class="state">${esc(v.say)}</div><p class="why">${esc(r.why)}</p>
      ${r.verdict === "no known conflict detected" ? `<p class="caveat">${CAVEAT}</p>` : ""}
      ${keplerDecision(r)}
      <div class="meta num">${r.signal ? esc(r.signal) + " · " : ""}KIC ${r.kic ?? "-"} · ${where} · answered by Relate in ${ms} ms</div>
      ${keplerRecords(r)}`;
    showBench("kepler");
    const sus = r.suspects;
    SKY.overlay = { kind: "vet", target: t, suspects: [] };
    if (sus.length) {
      const kics = [...new Set(sus.slice(0, 12).map((s) => s.kic))];
      const { result } = await ask({ type: "cypher", query: "MATCH (s:Star) WHERE s.kic IN $k RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec", params: { k: kics } });
      const at = new Map(result.rows.map((x) => [x.kic, x]));
      SKY.overlay.suspects = sus.slice(0, 12).map((s) => ({ ...s, ra: at.get(s.kic).ra, dec: at.get(s.kic).dec }));
    }
    revealSky();
    await showRoute(r, SKY.overlay.suspects);
    showSuspects(sus);
    showCypher(r);
    await showEvidence(r, SKY.overlay.suspects);
  }

  async function showEvidence(r, located) {
    const box = $("[data-evidence]");
    const rep = example?.report ? await loadReport(example.report).then((x) => ({ ...x, evidence: example.evidence })).catch(() => null) : null;
    const cov = coverage(r.target), top = topSource(r);
    const at = top && located.find((s) => s.kic === top.kic);
    const pa = at ? bearing(r.target.ra, r.target.dec, at.ra, at.dec) : null;
    renderEvidence(box, { rep, live: { cov, checks: nextChecks(r, top, cov, pa), cmd: command(r, lastArgs0) } });
  }

  async function showRoute(r, located) {
    const top = r.suspects.find((s) => s.plausible && s.direction !== "echo");
    const box = $("[data-route]");
    if (!top) {
      box.innerHTML = !r.target.positions.length
        ? `<h3>Route</h3><p class="lead">No detector route can be checked for this target.</p>`
        : `<h3>Route</h3><p class="lead">No star that can reach this one carries a matching signal.</p>
           <p class="note">Checked: every catalogued star within light-spread reach, the mirrored position through the field centre,
           and every star within 5 columns on the same module in each of ${r.target.positions.length} seasons.</p>`;
      return;
    }
    const src = located.find((s) => s.signal === top.signal) || top;
    const m = MECH[top.mechanism];
    let html = `<h3>Route <span class="tag" style="--c:var(${m.v})">${m.name}</span></h3><p class="lead">KIC ${top.kic} is ${arcsec(top.sep)} away, and ${m.words}.</p>`;
    if (top.mechanism === "Col-Anomaly" || top.mechanism === "Cross-Talk") html += ccdSeasons(r.target.positions, top);
    else if (top.mechanism === "Direct-PRF") html += await skyInset(r.target, src, top);
    else html += `<p class="note">The two stars sit on opposite sides of the field centre (RA ${RA0.toFixed(2)}°, Dec ${DEC0}°). A bright star's light can bounce off the optics and land at the mirrored position.</p>`;
    box.innerHTML = html;
  }

  function ccdSeasons(positions, top) {
    const W = 150, H = 140, cols = 1132, rows = 1070;
    const cells = [0, 1, 2, 3].map((season) => {
      const p = positions.find((q) => q.season === season);
      const rt = top.routes.find((x) => x.via === "column" && x.season === season);
      if (!p) return `<figure class="season"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="season ${season}: off the detector"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" style="fill:none;stroke:var(--line-2);stroke-dasharray:3 3"/></svg><span>Season ${season} · off the detector</span></figure>`;
      const x = (c) => 6 + (c / cols) * (W - 12), y = (rw) => H - 6 - (rw / rows) * (H - 12);
      let svg = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" style="fill:var(--bg);stroke:var(--line-2)"/>`;
      if (rt) {
        const sc = p.col + rt.dcol, sr = p.row + rt.drow;
        svg += `<rect x="${x(p.col) - 2.5}" y="4" width="5" height="${H - 8}" style="fill:var(--r-col);opacity:.22"/>`;
        svg += `<line x1="${x(sc)}" y1="${y(sr)}" x2="${x(p.col)}" y2="${y(p.row)}" style="stroke:var(--r-col);stroke-width:1.8"/>`;
        svg += `<circle cx="${x(sc)}" cy="${y(sr)}" r="4.5" style="fill:var(--src)"/>`;
      }
      svg += `<circle cx="${x(p.col)}" cy="${y(p.row)}" r="5" style="fill:none;stroke:var(--ink);stroke-width:1.8"/>`;
      const label = rt ? `${Math.abs(rt.dcol)} col · ${Math.abs(rt.drow)} rows` : "no shared column";
      return `<figure class="season${rt ? " hit" : ""}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="season ${season}, module ${p.module}: ${label}">${svg}</svg><span>Season ${season} · module ${p.module}<br>${label}</span></figure>`;
    }).join("");
    const n = top.routes.filter((x) => x.via === "column").length;
    return `<div class="seasons">${cells}</div><p class="note">Kepler rolled 90° each quarter, so each star landed on a different module each season. They share a column in <b>${n} of 4</b> seasons.</p>`;
  }

  async function skyInset(t, src, top) {
    const reach = prfReach(src.kepmag);
    const R = Math.max(top.sep * 1.6, Math.min(reach, top.sep * 3));
    const { result } = await ask({ type: "near", args: { ra: t.ra, dec: t.dec, r: R * Q.M_PER_ARCSEC } });
    const W = 420, H = 260, s = (Math.min(W, H) / 2 - 14) / R, cosd = Math.cos((t.dec * Math.PI) / 180);
    const X = (ra, dec) => [W / 2 - (ra - t.ra) * cosd * 3600 * s, H / 2 - (dec - t.dec) * 3600 * s];
    let svg = `<rect width="${W}" height="${H}" rx="6" style="fill:var(--bg)"/>`;
    const [sx, sy] = X(src.ra, src.dec);
    svg += `<circle cx="${sx}" cy="${sy}" r="${reach * s}" style="fill:var(--src);fill-opacity:.07;stroke:var(--src);stroke-opacity:.5;stroke-dasharray:3 4"/>`;
    for (const st of result) {
      const [x, y] = X(st.ra, st.dec);
      svg += `<circle cx="${x}" cy="${y}" r="${Math.max(1.2, (16 - st.m) * 0.7)}" style="fill:var(--ink);opacity:.3"/>`;
    }
    svg += `<line x1="${sx}" y1="${sy}" x2="${W / 2}" y2="${H / 2}" style="stroke:var(--r-sky);stroke-width:1.6"/>`;
    svg += `<circle cx="${sx}" cy="${sy}" r="${Math.max(4, (16 - src.kepmag) * 0.8)}" style="fill:var(--src)"/>`;
    svg += `<circle cx="${W / 2}" cy="${H / 2}" r="7" style="fill:none;stroke:var(--ink);stroke-width:1.8"/>`;
    return `<svg class="inset" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sky around your star: KIC ${top.kic} spreads light up to ${arcsec(reach)}, your star is ${arcsec(top.sep)} away">${svg}</svg>
      <p class="note">KIC ${top.kic} (Kp ${src.kepmag.toFixed(1)}) spreads light up to ${arcsec(reach)}. Your star is ${arcsec(top.sep)} away, inside that reach.</p>`;
  }

  function showSuspects(sus) {
    if (!sus.length) { $("[data-suspects]").innerHTML = `<h3>Matching signals</h3><p class="note">No catalogued signal on a star that can reach this one matches the period and timing.</p>`; return; }
    const rows = sus.slice(0, 10).map((s, i) => {
      const note = !s.plausible ? "depths make it unlikely" : s.direction === "echo" ? "yours is deeper: it echoes you" : i === 0 ? "likely source" : "possible source";
      const cls = [i === 0 && s.plausible && s.direction !== "echo" ? "lead-row" : "", !s.plausible ? "unlikely" : ""].join(" ").trim();
      return `<tr class="${cls}"><td><span class="sig">${esc(s.signal)}</span><span class="kic">KIC ${s.kic} · ${note}</span></td>`
        + `<td><span class="dot" style="--c:var(${MECH[s.mechanism].v})"></span>${MECH[s.mechanism].name}</td><td class="num">${arcsec(s.sep)}</td>`
        + `<td class="num">${s.ratio} · ${s.psig.toFixed(1)}σ${s.tsig === null ? "" : " / " + s.tsig.toFixed(1) + "σ"}</td></tr>`;
    }).join("");
    $("[data-suspects]").innerHTML = `<h3>Matching signals <span class="count num">${sus.length}</span></h3><div class="scroll-x"><table class="sus">
      <thead><tr><th>Signal</th><th>Route</th><th>Distance</th><th>Period · match</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  let lastArgs = null;
  function showCypher(r) {
    lastArgs = { kic: r.kic, period: r.period, epoch: r.epoch, depth: r.depth, ra: r.target.ra, dec: r.target.dec, kepmag: r.target.kepmag };
    $("[data-cypher]").innerHTML = highlight(Q.PATHWAYS.trim());
    $("[data-profile]").hidden = true;
    $("[data-profile-btn]").hidden = false;
  }
  $("[data-profile-btn]").addEventListener("click", async () => {
    if (!lastArgs) return;
    const { result, ms } = await ask({ type: "profile", args: lastArgs });
    const p = $("[data-profile]");
    p.hidden = false;
    p.textContent = `PROFILE (${ms} ms)\n` + JSON.stringify(result.plan ?? result, null, 1);
  });

  // ---------- TESS answer ----------
  let tessInfo = null;
  function tessProgress(m) {
    if (m.label === "tess ready") { tessInfo = m; return; }
    const v = $("[data-verdict]");
    if (!v.classList.contains("waiting")) return;
    const words = m.label === "tess download" ? "Downloading the TESS catalogue snapshot (1.4 MB)"
      : `${fmt.format(m.done)} of ${fmt.format(m.total)} ${m.label === "TESS stars" ? "stars" : "signals"} loaded into Relate`;
    v.querySelector(".why").textContent = words;
  }
  function tessWaiting() {
    if (tessInfo) return;
    show();
    const v = $("[data-verdict]");
    v.className = "verdict waiting";
    v.innerHTML = `<div class="state">Building the TESS graph</div><p class="why">Starting…</p><div class="meta num">Once per browser: 8,074 TOIs and 4,534 Gaia DR3 eclipsing binaries, in a second Relate store.</div>`;
  }
  // A Gaia DR3 eclipsing-binary row, straight from the ESA Gaia archive (the columns Phantom reads).
  const gaiaRecord = (id) => "https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=csv&QUERY="
    + encodeURIComponent(`SELECT source_id, frequency, reference_time, derived_primary_ecl_phase, derived_primary_ecl_depth, derived_secondary_ecl_phase, derived_secondary_ecl_depth FROM gaiadr3.vari_eclipsing_binary WHERE source_id=${id}`);
  const tessLead = (r) => r.matches.find((m) => m.src === "GaiaEB" && m.plausible && m.tsig !== null) || null;
  function tessDecision(r) {
    const m = tessLead(r);
    if (!m || !["contamination suspected", "eclipsing binary at this position"].includes(r.verdict)) return "";
    return m.same_star ? `<p class="decide"><b>Before you book telescope time:</b> look for unequal alternate dips and a secondary eclipse in the TESS light curve.</p>`
      : `<p class="decide"><b>Before you book telescope time:</b> resolve ${esc(m.star)}, ${m.sep}″ away, from the target at the predicted transit times below, or check the TESS pixels for a centroid shift toward it.</p>`;
  }
  function tessRecords(r) {
    const m = tessLead(r), links = [];
    if (r.tic) links.push(`<a href="https://exofop.ipac.caltech.edu/tess/target.php?id=${encodeURIComponent(r.tic)}" target="_blank" rel="noopener">${esc(r.toi || "TIC " + r.tic)} on ExoFOP</a>`);
    if (m && /^Gaia DR3 \d+$/.test(m.star)) links.push(`<a href="${gaiaRecord(m.star.slice(9))}" target="_blank" rel="noopener">${esc(m.star)}, eclipsing-binary row in the ESA Gaia archive</a>`);
    return `<p class="records">${links.length ? "Records: " + links.join(" · ") + ". " : ""}Periods, transit times, depths and positions come from the ExoFOP TOI table (10 Dec 2026) and Gaia DR3; separation, period ratio, timing offset and the needed depth are calculated by Phantom. Which star actually dims still needs an observation. Gaia DR3 data: ESA/Gaia/DPAC (<a href="https://github.com/sankalp2515/phantom/blob/main/docs/tess.md#gaia-dr3-credit" target="_blank" rel="noopener">credit and citations</a>).</p>`;
  }
  // The TESS light-curve check (analysis/tess_lightcurves.py, eval/tess_lightcurves.json), for the cases it covered.
  const LC = {
    "TOI-3063.01": "Alternate dips are 7.3 and 5.4 ppt (0.74 ± 0.05, 5σ from equal), as the binary's two eclipses are. A planet's dips would all be the same depth.",
    "TOI-4870.01": "A weak dip (980 ± 410 ppm, 2.4σ) at the phase of the binary's secondary eclipse; Gaia predicts 1,680 ppm.",
    "TOI-3258.01": "A weak dip (280 ± 110 ppm, 2.6σ) at the phase of the binary's secondary eclipse; Gaia predicts 500 ppm.",
    "TOI-4876.01": "The binary's predicted secondary eclipse (660 ppm) is not seen (−230 ± 290 ppm). This counts against the binary.",
    "TOI-3143.01": "Not testable: the predicted secondary eclipse (280 ppm) is below the light curve's noise.",
    "TOI-5008.01": "Not testable: the TOI's ephemeris does not line the dips up across sectors.",
    "TOI-3142.01": "Both eclipses are clearly present; their depth ratio (0.93) differs from Gaia's (0.61).",
  };
  const bjdToUTC = (b) => new Date((b - 2440587.5) * 86400000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  function showTess(w) {
    walkSeq++;
    show();
    const r = w.res, v = VERDICT[r.verdict] || { cls: "", say: r.verdict };
    $("[data-verdict]").className = `verdict ${v.cls}`;
    const built = tessInfo && tessInfo.built ? ` · TESS graph built in ${(tessInfo.ms / 1000).toFixed(1)} s` : "";
    $("[data-verdict]").innerHTML = `<div class="state">${esc(v.say)}</div><p class="why">${esc(r.why)}</p>
      ${r.verdict === "no known conflict detected" ? `<p class="caveat">Phantom checks catalogued signals only. Most TESS false positives are found by ground-based photometry on stars no catalogue lists as variable.</p>` : ""}
      ${tessDecision(r)}
      <div class="meta num">${r.toi ? `${esc(r.toi)} · TIC ${r.tic} · TFOPWG ${esc(r.disposition || "no disposition")} · ` : "your position · "}answered by Relate in ${w.ms} ms${built}</div>
      ${tessRecords(r)}`;
    showBench("tess");
    tessMap.show(w);
    viewbar.hidden = false;
    setView("tess");
    funnelWords("tess");
    const signals = w.around.reduce((a, s) => a + s.nsig, 0);
    const plaus = new Set(r.matches.filter((m) => m.plausible && !m.same_star && m.tsig !== null).map((m) => m.star)).size;
    setK("nodes", fmt.format(w.totals.stars + w.totals.signals)); setK("reached", fmt.format(w.around.length));
    setK("signals", fmt.format(signals)); setK("matches", fmt.format(r.matches.length)); setK("sources", fmt.format(plaus));
    setK("ms", `TESS store: ${w.storage === "OPFS" ? "saved in this browser" : "in memory"}`);
    funnel.querySelector(".end").classList.toggle("hit", r.verdict === "contamination suspected");
    funnel.hidden = false;
    const cmd = r.toi ? `phantom tess --toi ${r.toi.replace("TOI-", "")}` : `phantom tess --ra ${r.ra} --dec ${r.dec} --period ${r.period}${r.epoch !== null ? " --epoch-bjd " + r.epoch : ""}${r.depth ? " --depth " + Math.round(r.depth * 1e6) : ""}${r.tmag ? " --tmag " + r.tmag : ""}`;
    let html = `<h3>Next check</h3><p class="lead">${esc(r.next_check || "Nothing catalogued to check. A centroid or difference-image test on the TESS pixels is the next step before follow-up.")}</p>`;
    if (r.next_transits_bjd) html += `<p class="note">Predicted next transits: ${r.next_transits_bjd.map((b) => `<span class="num">BJD ${b.toFixed(3)}</span> (${bjdToUTC(b)})`).join(", ")}.</p>`;
    if (LC[r.toi]) html += `<p class="note"><b>TESS light-curve check:</b> ${esc(LC[r.toi])} <a href="https://github.com/sankalp2515/phantom/blob/main/docs/tess.md#checked-against-tesss-own-light-curves" target="_blank" rel="noopener">Method and data</a></p>`;
    if (r.comment) html += `<p class="note">ExoFOP comment: “${esc(r.comment)}”</p>`;
    html += `<p class="note">The same answer on the command line: <code>${esc(cmd)}</code></p>`;
    $("[data-route]").innerHTML = html;
    if (!r.matches.length) $("[data-suspects]").innerHTML = `<h3>Matching signals</h3><p class="note">No TOI or Gaia DR3 eclipsing binary within 3′ runs on this period and transit time.</p>`;
    else {
      const rows = r.matches.slice(0, 10).map((m, i) => {
        const note = m.same_star ? "same position" : !m.plausible ? "too faint to make the dip" : i === 0 ? "lead" : "";
        const cls = [i === 0 && m.plausible ? "lead-row" : "", !m.plausible ? "unlikely" : ""].join(" ").trim();
        return `<tr class="${cls}"><td><span class="sig">${esc(m.signal)}</span><span class="kic">${m.src === "GaiaEB" ? "Gaia eclipsing binary" : esc(m.star) + " · " + esc(m.disposition || "-")}${note ? " · " + note : ""}</span></td>`
          + `<td class="num">${m.sep}″</td><td class="num">${m.ratio === 1 ? "1:1" : "1:" + m.ratio} · ${m.psig}σ</td>`
          + `<td class="num">${m.tsig === null ? "no time" : `${m.resid_h} h · ${m.tsig}σ`}</td>`
          + `<td class="num">${m.needed_depth ? Math.round(100 * m.needed_depth) + "%" + (m.src === "GaiaEB" ? " / " + Math.round(100 * m.depth) + "%" : "") : "-"}</td></tr>`;
      }).join("");
      $("[data-suspects]").innerHTML = `<h3>Matching signals <span class="count num">${r.matches.length}</span></h3><div class="scroll-x"><table class="sus">
        <thead><tr><th>Signal</th><th>Away</th><th>Period</th><th>Transit time</th><th>Needs / has</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="note">"Needs" is the eclipse depth that star would need on its own to make this dip once its light is mixed with the target's; "has" is the depth Gaia measured.</p>`;
    }
    $("[data-cypher]").innerHTML = highlight(w.query);
    $("[data-profile-btn]").hidden = true; $("[data-profile]").hidden = true;
    $("[data-evidence]").hidden = true;
    lastArgs = null;
    tessCv.setAttribute("aria-label", `Sky within 3 arcminutes of ${r.toi || "the target"}: ${w.around.length} catalogued stars, ${r.matches.length} with a signal on the same clock.`);
    tessCv.dataset.matches = r.matches.map((m) => m.signal).join("|");
  }

  async function showFamily(f, ms) {
    showBench("family");
    show();
    const counts = {};
    for (const e of f.echoes) counts[e.mechanism] = (counts[e.mechanism] || 0) + 1;
    const far = [...f.echoes].sort((a, b) => b.sep - a.sep)[0];
    $("[data-verdict]").className = "verdict contam";
    $("[data-verdict]").innerHTML = `<div class="state">A family of ${fmt.format(f.echoes.length)} echoes</div>
      <p class="why">KIC ${f.source_kic} (Kp ${f.kepmag.toFixed(2)}) can explain ${fmt.format(f.echoes.length)} catalogued signals on ${fmt.format(f.stars)} other stars${far ? `, the farthest ${arcsec(far.sep)} away` : ""}.</p>
      <div class="meta num">${f.sources.length} period entr${f.sources.length === 1 ? "y" : "ies"} on the source · answered by Relate in ${ms} ms</div>`;
    SKY.overlay = { kind: "family", src: { ra: f.ra, dec: f.dec }, echoes: f.echoes };
    revealSky();
    $("[data-route]").innerHTML = `<h3>Routes</h3>` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([m, n]) =>
      `<p class="lead"><b class="num" style="color:var(${MECH[m].v})">${fmt.format(n)}</b> by ${MECH[m].name.toLowerCase()}: ${MECH[m].words}.</p>`).join("")
      + `<p class="note">A cone search around the source misses every echo carried by the detector or the optics.</p>`;
    const rows = f.echoes.slice().sort((a, b) => b.sep - a.sep).slice(0, 12).map((e) =>
      `<tr><td><span class="sig">${esc(e.echo)}</span><span class="kic">KIC ${e.kic}</span></td><td><span class="dot" style="--c:var(${MECH[e.mechanism].v})"></span>${MECH[e.mechanism].name}</td><td class="num">${arcsec(e.sep)}</td></tr>`).join("");
    $("[data-suspects]").innerHTML = `<h3>Farthest echoes</h3><div class="scroll-x"><table class="sus"><thead><tr><th>Signal</th><th>Route</th><th>Distance</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    $("[data-cypher]").innerHTML = highlight(Q.FAMILY_SOURCES.trim() + "\n\n// then, for each source period:\n" + Q.PATHWAYS.trim());
    $("[data-profile-btn]").hidden = true; $("[data-profile]").hidden = true;
    $("[data-evidence]").hidden = true;
    lastArgs = null;
  }

  root.querySelector("[data-start]")?.addEventListener("click", () => start());
  const qs = new URLSearchParams(location.search), ex = qs.get("ex");
  if (root.dataset.deeplink !== "off") {
    if (ex && EXAMPLES[ex]) queued = ex;
    else if (qs.get("signal")) queued = { signal: qs.get("signal") };
    else if (qs.get("source")) queued = { source: qs.get("source") };
    else if (qs.get("toi")) queued = { toi: qs.get("toi") };
    else if (qs.get("tperiod")) {
      queued = {};
      for (const k of ["tra", "tdec", "tmag", "tperiod", "tepoch", "tdepth"]) if (qs.get(k)) queued[k] = qs.get(k);
    }
    else if (qs.get("period")) {
      queued = {};
      for (const k of ["kic", "period", "epoch", "depth", "ra", "dec", "kepmag"]) if (qs.get(k)) queued[k] = qs.get(k);
    }
  }
  if (queued && isTess(queued)) {   // a TESS link answers from the TESS store without waiting for Kepler's
    const q = queued; queued = null;
    typeof q === "string" ? runExample(q) : runCustom(q);
  } else if (autostart) start();
  return { start };
}
