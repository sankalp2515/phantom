// The product: Phantom's vetting engine running on Relate WASM in a worker.
// Same Cypher as the CLI and the MCP server (see ../queries.js, generated from the Python package).
import * as Q from "../queries.js";
import { prfReach } from "../phantom.js";
import { css, fit, fmt, highlight, reduced } from "./site.js";

const VERDICT = {
  "contamination suspected": { cls: "contam", say: "Contamination suspected" },
  "no known conflict detected": { cls: "clear", say: "No known conflict detected" },
  "insufficient evidence": { cls: "insuff", say: "Insufficient evidence" },
  "conflicting evidence": { cls: "conflict", say: "Conflicting evidence" },
  "known signal": { cls: "known", say: "Known signal" },
};
const MECH = {
  "Direct-PRF": { v: "--r-sky", name: "Sky", words: "its light spreads across the sky onto your star" },
  "Col-Anomaly": { v: "--r-col", name: "Detector column", words: "it sits on the same CCD column, and charge bleeds along that column" },
  "Cross-Talk": { v: "--r-xtalk", name: "Readout cross-talk", words: "the electronics reading its output leak into the output that reads your star" },
  "Reflection": { v: "--r-optics", name: "Optics", words: "its light reflects off the optics onto the mirrored side of the field" },
};
const EXAMPLES = {
  koi3132: { mode: "new", f: { kic: 9541295, period: 0.536650319, epoch: 131.71106, depth: 41.9 } },
  column: { mode: "known", f: { signal: "002711606-01" } },
  rrlyr: { mode: "family", f: { source: 7198959 } },
  astra: { mode: "new", f: { kic: 5689121, period: 13.8, ra: 285.90786, dec: 40.94198, kepmag: 16.332 } },
  kepler10: { mode: "known", f: { signal: "KOI-72.01" } },
};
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

  function start() {
    if (worker) return;
    readyState = "loading";
    root.classList.add("loading");
    worker = new Worker(new URL("../worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") return progress(m);
      if (m.type === "ready") return ready(m);
      if (m.type === "error") { $("[data-status]").textContent = "Relate failed to start: " + m.error; $("[data-step]").textContent = m.error; return; }
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id);
      m.error ? p.rej(new Error(m.error)) : p.res({ result: m.result, ms: m.ms });
    };
    worker.postMessage({ type: "open" });
  }

  function progress(m) {
    const i = STAGES.indexOf(m.label);
    const frac = i < 0 ? 0.02 : (i + m.done / m.total) / STAGES.length;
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
    if (queued) { const q = queued; queued = null; runExample(q); }
  }

  // ---------- sky ----------
  const SKY = { stars: [], overlay: null };
  function project(ra, dec) {
    const r = Math.PI / 180, d = dec * r, d0 = DEC0 * r, dr = (ra - RA0) * r;
    const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(dr);
    return [-(Math.cos(d) * Math.sin(dr)) / cosc / r, (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(dr)) / cosc / r];
  }
  function drawSky() {
    const cv = $("canvas.app-sky");
    const { g, w, h } = fit(cv);
    const s = Math.min(w, h) / (2 * 8.2);
    const X = (ra, dec) => { const [x, y] = project(ra, dec); return [w / 2 + x * s, h / 2 - y * s]; };
    const star = css("--star"), ink = css("--ink");
    g.clearRect(0, 0, w, h);
    const dim = SKY.overlay ? 0.55 : 1;
    for (const st of SKY.stars) {
      const [x, y] = X(st.ra, st.dec);
      const a = Math.max(0.12, Math.min(0.8, (17 - (st.m || 15)) / 8)) * dim;
      const z = st.m && st.m < 11 ? 1.7 : 1.05;
      g.fillStyle = `rgba(${star},${a})`; g.fillRect(x, y, z, z);
    }
    const o = SKY.overlay, legend = [];
    if (o && o.kind === "vet") {
      const [tx, ty] = X(o.target.ra, o.target.dec);
      o.suspects.slice(0, 12).forEach((su, i) => {
        const [sx, sy] = X(su.ra, su.dec);
        const c = css(MECH[su.mechanism].v);
        g.strokeStyle = c; g.globalAlpha = i === 0 ? 1 : 0.4; g.lineWidth = i === 0 ? 2 : 1;
        g.beginPath();
        if (su.mechanism === "Reflection") { const [cx, cy] = X(RA0, DEC0); g.setLineDash([5, 5]); g.moveTo(sx, sy); g.lineTo(cx, cy); g.lineTo(tx, ty); }
        else { g.moveTo(sx, sy); g.lineTo(tx, ty); }
        g.stroke(); g.setLineDash([]);
        g.fillStyle = i === 0 ? css("--src") : c; g.beginPath(); g.arc(sx, sy, i === 0 ? 5 : 2.6, 0, 7); g.fill();
        g.globalAlpha = 1;
      });
      g.strokeStyle = ink; g.lineWidth = 1.8; g.beginPath(); g.arc(tx, ty, 9, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(tx - 16, ty); g.lineTo(tx - 11, ty); g.moveTo(tx + 11, ty); g.lineTo(tx + 16, ty);
      g.moveTo(tx, ty - 16); g.lineTo(tx, ty - 11); g.moveTo(tx, ty + 11); g.lineTo(tx, ty + 16); g.stroke();
      legend.push(`<span><i class="ring"></i>your star</span>`);
      if (o.suspects.length) legend.push(`<span><i style="--c:var(--src)"></i>likely source</span>`);
      for (const m of new Set(o.suspects.slice(0, 12).map((x) => x.mechanism))) legend.push(`<span><i class="ln" style="--c:var(${MECH[m].v})"></i>${MECH[m].name}</span>`);
    } else if (o && o.kind === "family") {
      const [sx, sy] = X(o.src.ra, o.src.dec);
      for (const e of o.echoes) {
        const [ex, ey] = X(e.ra, e.dec), c = css(MECH[e.mechanism].v);
        g.strokeStyle = c; g.globalAlpha = 0.35; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = c; g.fillRect(ex - 1.5, ey - 1.5, 3, 3);
      }
      g.fillStyle = css("--src"); g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fill();
      legend.push(`<span><i style="--c:var(--src)"></i>source star</span>`);
      for (const m of new Set(o.echoes.map((e) => e.mechanism))) legend.push(`<span><i class="ln" style="--c:var(${MECH[m].v})"></i>echo · ${MECH[m].name}</span>`);
    } else {
      legend.push(`<span>${fmt.format(SKY.stars.length)} Kepler stars with a catalogued signal</span>`);
    }
    $("[data-legend]").innerHTML = legend.join("");
  }
  new ResizeObserver(() => SKY.stars.length && drawSky()).observe($("canvas.app-sky"));
  addEventListener("themechange", () => SKY.stars.length && drawSky());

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
    tabs.forEach((b) => { const on = b.dataset.mode === m; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    root.querySelectorAll(".mode").forEach((d) => { d.hidden = d.dataset.mode !== m; });
  }
  const form = $("form.ask");
  form.addEventListener("submit", (e) => { e.preventDefault(); check(); });
  root.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => runExample(b.dataset.ex)));
  function runExample(name) {
    if (readyState !== "ready") { queued = name; start(); return; }
    const ex = EXAMPLES[name];
    root.querySelectorAll("[data-ex]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ex === name)));
    setMode(ex.mode);
    for (const el of form.querySelectorAll("input")) el.value = "";
    for (const [k, v] of Object.entries(ex.f)) form.elements[k].value = v;
    const more = form.querySelector(".more"); if (more) more.open = ex.f.ra !== undefined;
    check();
  }

  async function check() {
    const f = form.elements, go = $("[data-go]");
    go.disabled = true; root.classList.add("busy");
    try {
      if (mode === "family") {
        const kic = num(f.source.value);
        if (!kic) throw new Error("Enter a source KIC number.");
        const { result, ms } = await ask({ type: "family", kic });
        showFamily(result, ms);
      } else {
        let msg;
        if (mode === "known") {
          if (!f.signal.value.trim()) throw new Error("Enter a signal id, such as KOI-3132.01 or 002711606-01.");
          msg = { type: "vetSignal", signalId: f.signal.value.trim() };
        } else {
          const epoch = num(f.epoch.value);
          msg = { type: "vet", args: {
            kic: num(f.kic.value), period: num(f.period.value), epoch: epoch === null ? null : epoch - 67.0,
            depth: num(f.depth.value) === null ? null : num(f.depth.value) / 1e6,
            ra: num(f.ra.value), dec: num(f.dec.value), kepmag: num(f.kepmag.value) } };
          if (msg.args.period === null) throw new Error("A period in days is needed.");
          if (msg.args.kic === null && msg.args.ra === null) throw new Error("Enter a KIC number, or RA and Dec for a star outside the catalogue.");
        }
        const { result, ms } = await ask(msg);
        await showVet(result, ms);
      }
    } catch (err) {
      show();
      $("[data-verdict]").className = "verdict err";
      $("[data-verdict]").innerHTML = `<div class="state">Could not check</div><p class="why">${esc(err.message)}</p>`;
      $("[data-route]").innerHTML = ""; $("[data-suspects]").innerHTML = "";
    } finally { go.disabled = false; root.classList.remove("busy"); }
  }
  function show() {
    const a = $("[data-answer]"), v = $("[data-verdict]");
    a.hidden = false; v.hidden = false;
    for (const el of [a, v]) { el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
    const top = $(".view").getBoundingClientRect().top;
    if (top < 60 || top > innerHeight * 0.6) $(".view").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  // ---------- vet answer ----------
  async function showVet(r, ms) {
    show();
    const v = VERDICT[r.verdict] || { cls: "", say: r.verdict };
    const t = r.target;
    const where = t.catalogued ? "catalogued Kepler star"
      : t.positions.length ? `detector position estimated from neighbours (${t.positions.length} seasons)`
      : "no detector position";
    $("[data-verdict]").className = `verdict ${v.cls}`;
    $("[data-verdict]").innerHTML = `<div class="state">${esc(v.say)}</div><p class="why">${esc(r.why)}</p>
      <div class="meta num">${r.signal ? esc(r.signal) + " · " : ""}KIC ${r.kic ?? "-"} · ${where} · answered by Relate in ${ms} ms</div>`;
    const sus = r.suspects;
    SKY.overlay = { kind: "vet", target: t, suspects: [] };
    if (sus.length) {
      const kics = [...new Set(sus.slice(0, 12).map((s) => s.kic))];
      const { result } = await ask({ type: "cypher", query: "MATCH (s:Star) WHERE s.kic IN $k RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec", params: { k: kics } });
      const at = new Map(result.rows.map((x) => [x.kic, x]));
      SKY.overlay.suspects = sus.slice(0, 12).map((s) => ({ ...s, ra: at.get(s.kic).ra, dec: at.get(s.kic).dec }));
    }
    drawSky();
    await showRoute(r, SKY.overlay.suspects);
    showSuspects(sus);
    showCypher(r);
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

  async function showFamily(f, ms) {
    show();
    const counts = {};
    for (const e of f.echoes) counts[e.mechanism] = (counts[e.mechanism] || 0) + 1;
    const far = [...f.echoes].sort((a, b) => b.sep - a.sep)[0];
    $("[data-verdict]").className = "verdict contam";
    $("[data-verdict]").innerHTML = `<div class="state">A family of ${fmt.format(f.echoes.length)} echoes</div>
      <p class="why">KIC ${f.source_kic} (Kp ${f.kepmag.toFixed(2)}) can explain ${fmt.format(f.echoes.length)} catalogued signals on ${fmt.format(f.stars)} other stars${far ? `, the farthest ${arcsec(far.sep)} away` : ""}.</p>
      <div class="meta num">${f.sources.length} period entr${f.sources.length === 1 ? "y" : "ies"} on the source · answered by Relate in ${ms} ms</div>`;
    SKY.overlay = { kind: "family", src: { ra: f.ra, dec: f.dec }, echoes: f.echoes };
    drawSky();
    $("[data-route]").innerHTML = `<h3>Routes</h3>` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([m, n]) =>
      `<p class="lead"><b class="num" style="color:var(${MECH[m].v})">${fmt.format(n)}</b> by ${MECH[m].name.toLowerCase()}: ${MECH[m].words}.</p>`).join("")
      + `<p class="note">A cone search around the source misses every echo carried by the detector or the optics.</p>`;
    const rows = f.echoes.slice().sort((a, b) => b.sep - a.sep).slice(0, 12).map((e) =>
      `<tr><td><span class="sig">${esc(e.echo)}</span><span class="kic">KIC ${e.kic}</span></td><td><span class="dot" style="--c:var(${MECH[e.mechanism].v})"></span>${MECH[e.mechanism].name}</td><td class="num">${arcsec(e.sep)}</td></tr>`).join("");
    $("[data-suspects]").innerHTML = `<h3>Farthest echoes</h3><div class="scroll-x"><table class="sus"><thead><tr><th>Signal</th><th>Route</th><th>Distance</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    $("[data-cypher]").innerHTML = highlight(Q.FAMILY_SOURCES.trim() + "\n\n// then, for each source period:\n" + Q.PATHWAYS.trim());
    $("[data-profile-btn]").hidden = true; $("[data-profile]").hidden = true;
    lastArgs = null;
  }

  root.querySelector("[data-start]")?.addEventListener("click", start);
  if (autostart) start();
  const ex = new URLSearchParams(location.search).get("ex");
  if (ex && EXAMPLES[ex] && root.dataset.deeplink !== "off") queued = ex;
  return { start };
}
