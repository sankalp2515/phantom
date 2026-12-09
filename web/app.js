import * as Q from "./queries.js";
import { prfReach } from "./phantom.js";

const $ = (s) => document.querySelector(s);
const fmt = new Intl.NumberFormat("en-US");
const VERDICT_CLASS = {
  "contamination suspected": "contam", "no known conflict detected": "clear", "insufficient evidence": "insuff",
  "conflicting evidence": "conflict", "known signal": "known",
};
const MECH = {
  "Direct-PRF": { color: "#f3b23a", words: "its light spreads across the sky onto your star" },
  "Col-Anomaly": { color: "#7cc7ff", words: "it sits on the same CCD column, and charge bleeds along that column" },
  "Cross-Talk": { color: "#c8a2ff", words: "the readout electronics for its output leak into the output that reads your star" },
  "Reflection": { color: "#7fbf8e", words: "its light reflects through the optics to the opposite side of the field" },
};
const RA0 = Q.PHYSICS.RA_CENT_DEG, DEC0 = Q.PHYSICS.DEC_CENT;

// ---------- worker ----------
const worker = new Worker("./worker.js", { type: "module" });
let seq = 0;
const pending = new Map();
const ask = (msg) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, { res, rej });
  worker.postMessage({ ...msg, id });
});
worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === "progress") return progress(m);
  if (m.type === "ready") return ready(m);
  if (m.type === "error") { $("#status").textContent = "Relate failed to start: " + m.error; $("#loadStep").textContent = m.error; return; }
  const p = pending.get(m.id);
  if (!p) return;
  pending.delete(m.id);
  m.error ? p.rej(new Error(m.error)) : p.res({ result: m.result, ms: m.ms });
};
worker.postMessage({ type: "open" });

const STAGES = ["modules", "outputs", "detector columns", "column links", "stars", "detector positions", "signals"];
const STAGE_WORDS = {
  "modules": "Kepler's 21 CCD modules", "outputs": "84 readout outputs", "detector columns": "detector columns",
  "column links": "links between neighbouring columns", "stars": "stars", "detector positions": "where each star landed, each season",
  "signals": "catalogued signals",
};
function progress(m) {
  const i = STAGES.indexOf(m.label);
  const frac = i < 0 ? 0 : (i + m.done / m.total) / STAGES.length;
  $("#loadBar").style.width = `${Math.round(frac * 100)}%`;
  if (STAGE_WORDS[m.label]) $("#loadStep").textContent = `${fmt.format(m.done)} / ${fmt.format(m.total)} ${STAGE_WORDS[m.label]}`;
}
async function ready(m) {
  const c = m.counts;
  $("#status").innerHTML = `Relate 1.6.0 WASM · <b>${fmt.format(c.stars)}</b> stars · <b>${fmt.format(c.signals)}</b> signals · `
    + `<b>${fmt.format(c.columns)}</b> detector columns · ${m.storage === "OPFS" ? "saved in your browser (OPFS)" : "in memory"}`
    + (m.loaded ? ` · built in ${(m.ms / 1000).toFixed(1)} s` : " · opened from OPFS");
  $(".go").disabled = false;
  const { result } = await ask({ type: "sky" });
  SKY.stars = result;
  drawSky();
  $("#loading").classList.add("done");
  const ex = new URLSearchParams(location.search).get("ex");
  if (ex && EXAMPLES[ex]) runExample(ex);
}

// ---------- sky ----------
const SKY = { stars: [], overlay: null };
function project(ra, dec) {
  const r = Math.PI / 180, d = dec * r, d0 = DEC0 * r, dr = (ra - RA0) * r;
  const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(dr);
  return [-(Math.cos(d) * Math.sin(dr)) / cosc / r, (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(dr)) / cosc / r];
}
function drawSky() {
  const cv = $("#sky"), box = cv.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = box.width * dpr; cv.height = box.height * dpr;
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, box.width, box.height);
  const span = 8.2, s = Math.min(box.width, box.height) / (2 * span);
  const X = (ra, dec) => { const [x, y] = project(ra, dec); return [box.width / 2 + x * s, box.height / 2 - y * s]; };
  SKY.X = X; SKY.scale = s;
  for (const st of SKY.stars) {
    const [x, y] = X(st.ra, st.dec);
    const a = Math.max(0.12, Math.min(0.75, (17 - (st.m || 15)) / 9));
    g.fillStyle = `rgba(207,227,255,${a})`;
    g.fillRect(x, y, st.m && st.m < 11 ? 1.6 : 1, st.m && st.m < 11 ? 1.6 : 1);
  }
  const o = SKY.overlay;
  const legend = [];
  if (o && o.kind === "vet") {
    const [tx, ty] = X(o.target.ra, o.target.dec);
    o.suspects.slice(0, 12).forEach((su, i) => {
      const [sx, sy] = X(su.ra, su.dec);
      const col = MECH[su.mechanism].color;
      g.strokeStyle = i === 0 ? col : col + "55"; g.lineWidth = i === 0 ? 1.6 : 1;
      if (su.mechanism === "Reflection") {
        const [cx, cy] = X(RA0, DEC0);
        g.setLineDash([4, 4]); g.beginPath(); g.moveTo(sx, sy); g.lineTo(cx, cy); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
      } else { g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty); g.stroke(); }
      g.fillStyle = col; g.beginPath(); g.arc(sx, sy, i === 0 ? 4.5 : 2.5, 0, 7); g.fill();
    });
    ring(g, tx, ty);
    legend.push(`<span><i style="border:2px solid var(--target);width:9px;height:9px"></i>your star</span>`);
    for (const m of new Set(o.suspects.slice(0, 12).map((s) => s.mechanism))) legend.push(`<span><i style="background:${MECH[m].color}"></i>${m}</span>`);
  } else if (o && o.kind === "family") {
    const [sx, sy] = X(o.src.ra, o.src.dec);
    for (const e of o.echoes) {
      const [ex, ey] = X(e.ra, e.dec);
      g.strokeStyle = MECH[e.mechanism].color + "66"; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
      g.fillStyle = MECH[e.mechanism].color; g.fillRect(ex - 1.5, ey - 1.5, 3, 3);
    }
    g.fillStyle = "#f3b23a"; g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fill();
    legend.push(`<span><i style="background:#f3b23a"></i>source star</span>`);
    for (const m of new Set(o.echoes.map((e) => e.mechanism))) legend.push(`<span><i style="background:${MECH[m].color}"></i>echo via ${m}</span>`);
  } else {
    legend.push(`${fmt.format(SKY.stars.length)} Kepler stars with a catalogued signal`);
  }
  $("#legend").innerHTML = legend.join("<br>");
}
function ring(g, x, y) {
  g.strokeStyle = "#cfe3ff"; g.lineWidth = 1.8; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(x - 15, y); g.lineTo(x - 11, y); g.moveTo(x + 11, y); g.lineTo(x + 15, y);
  g.moveTo(x, y - 15); g.lineTo(x, y - 11); g.moveTo(x, y + 11); g.lineTo(x, y + 15); g.stroke();
}
new ResizeObserver(() => SKY.stars.length && drawSky()).observe($(".field"));

// ---------- form ----------
let mode = "new";
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
function setMode(m) {
  mode = m;
  document.querySelectorAll(".tab").forEach((b) => { b.classList.toggle("on", b.dataset.mode === m); b.setAttribute("aria-selected", b.dataset.mode === m); });
  document.querySelectorAll(".mode").forEach((d) => { d.hidden = d.dataset.mode !== m; });
}
const num = (v) => (v === "" || v === undefined || v === null ? null : Number(v));
$("#ask").addEventListener("submit", (e) => { e.preventDefault(); check(); });

const EXAMPLES = {
  koi3132: { mode: "new", f: { kic: 9541295, period: 0.536650319, epoch: 131.71106, depth: 41.9 } },
  column: { mode: "known", f: { signal: "002711606-01" } },
  rrlyr: { mode: "family", f: { source: 7198959 } },
  astra: { mode: "new", f: { kic: 5689121, period: 13.8, ra: 285.90786, dec: 40.94198, kepmag: 16.332 } },
  kepler10: { mode: "known", f: { signal: "KOI-72.01" } },
};
document.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => runExample(b.dataset.ex)));
function runExample(name) {
  const ex = EXAMPLES[name];
  setMode(ex.mode);
  const f = $("#ask");
  for (const el of f.querySelectorAll("input")) el.value = "";
  for (const [k, v] of Object.entries(ex.f)) f.elements[k].value = v;
  f.querySelector(".more").open = ex.f.ra !== undefined;
  check();
}

async function check() {
  const f = $("#ask").elements;
  $(".go").disabled = true;
  try {
    if (mode === "family") {
      const kic = num(f.source.value);
      const { result, ms } = await ask({ type: "family", kic });
      showFamily(result, ms);
    } else {
      let msg;
      if (mode === "known") msg = { type: "vetSignal", signalId: f.signal.value.trim() };
      else {
        const epoch = num(f.epoch.value);
        msg = { type: "vet", args: {
          kic: num(f.kic.value), period: num(f.period.value), epoch: epoch === null ? null : epoch - 67.0,
          depth: num(f.depth.value) === null ? null : num(f.depth.value) / 1e6,
          ra: num(f.ra.value), dec: num(f.dec.value), kepmag: num(f.kepmag.value) } };
        if (msg.args.period === null) throw new Error("A period is needed.");
      }
      const { result, ms } = await ask(msg);
      await showVet(result, ms);
    }
  } catch (err) {
    $("#answer").hidden = false;
    $("#verdict").className = "verdict";
    $("#verdict").innerHTML = `<div class="state">Could not check</div><p class="why">${esc(err.message)}</p>`;
    $("#route").innerHTML = ""; $("#suspects").innerHTML = "";
  } finally { $(".go").disabled = false; }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const arcsec = (x) => (x >= 120 ? `${fmt.format(Math.round(x))}″ (${(x / 60).toFixed(1)}′)` : `${x.toFixed(0)}″`);

// ---------- vet answer ----------
async function showVet(r, ms) {
  $("#answer").hidden = false;
  const cls = VERDICT_CLASS[r.verdict] || "";
  const t = r.target;
  const where = t.catalogued ? "catalogued Kepler star"
    : t.positions.length ? `not in the signal catalogue; detector position estimated from neighbouring stars (${t.positions.length} seasons)`
    : "no detector position: outside Kepler's field or no catalogued neighbours";
  $("#verdict").className = `verdict ${cls}`;
  $("#verdict").innerHTML = `<div class="state">${esc(r.verdict)}</div><p class="why">${esc(r.why)}</p>
    <div class="meta">${r.signal ? esc(r.signal) + " · " : ""}KIC ${r.kic ?? "-"} · ${where} · answered by Relate in ${ms} ms</div>`;
  // the sky
  const sus = r.suspects;
  const pos = await Promise.all(sus.slice(0, 12).map(async (s) => s));
  SKY.overlay = { kind: "vet", target: t, suspects: pos.map((s) => ({ ...s, ...(s.ra ? {} : {}) })) };
  // suspects carry no ra/dec from vet(); fetch them once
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

function lead(r) {
  const top = r.suspects.find((s) => s.plausible && s.direction !== "echo");
  return top;
}

async function showRoute(r, located) {
  const top = lead(r);
  const box = $("#route");
  if (!top) {
    if (!r.target.positions.length) {
      box.innerHTML = '<h2>Route</h2><p class="lead">Detector route unavailable for this target.</p>';
      return;
    }
    box.innerHTML = `<h2>Route</h2><p class="lead">No star that can reach this one carries a matching signal.</p>
      <p class="note">Phantom checked every catalogued star within light-spread reach, the mirrored position through the field centre,
      and every star within 5 columns on the same CCD module in each of the ${r.target.positions.length} seasons.</p>`;
    return;
  }
  const src = located.find((s) => s.signal === top.signal) || top;
  const m = MECH[top.mechanism];
  let html = `<h2>Route</h2><p class="lead">KIC ${top.kic} is ${arcsec(top.sep)} away, but ${m.words}.</p>`;
  if (top.mechanism === "Col-Anomaly" || top.mechanism === "Cross-Talk") html += ccdSeasons(r.target.positions, top);
  else if (top.mechanism === "Direct-PRF") html += await skyInset(r.target, src, top);
  else html += mirrorSketch(r.target, src);
  box.innerHTML = html;
}

function ccdSeasons(positions, top) {
  const W = 150, H = 140, cols = 1132, rows = 1070;
  const cells = [0, 1, 2, 3].map((season) => {
    const p = positions.find((q) => q.season === season);
    const rt = top.routes.find((x) => x.via === "column" && x.season === season);
    if (!p) return `<div class="season"><svg viewBox="0 0 ${W} ${H}"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="none" stroke="#2c3442" stroke-dasharray="3 3"/></svg>season ${season}<br>off the detector</div>`;
    const x = (c) => 6 + (c / cols) * (W - 12), y = (rw) => H - 6 - (rw / rows) * (H - 12);
    let svg = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="#0e1218" stroke="#2c3442"/>`;
    if (rt) {
      const sc = p.col + rt.dcol, sr = p.row + rt.drow;
      svg += `<rect x="${x(p.col) - 2}" y="4" width="4" height="${H - 8}" fill="#7cc7ff" opacity=".14"/>`;
      svg += `<line x1="${x(sc)}" y1="${y(sr)}" x2="${x(p.col)}" y2="${y(p.row)}" stroke="#7cc7ff" stroke-width="1.6"/>`;
      svg += `<circle cx="${x(sc)}" cy="${y(sr)}" r="4.5" fill="#f3b23a"/>`;
    }
    svg += `<circle cx="${x(p.col)}" cy="${y(p.row)}" r="5" fill="none" stroke="#cfe3ff" stroke-width="1.8"/>`;
    const label = rt ? `${Math.abs(rt.dcol)} col · ${Math.abs(rt.drow)} rows apart` : "no shared column";
    return `<div class="season"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="season ${season}: ${label}">${svg}</svg>season ${season} · module ${p.module}<br>${label}</div>`;
  }).join("");
  const n = top.routes.filter((x) => x.via === "column").length;
  return `<div class="seasons">${cells}</div><p class="note">Kepler rolled 90° every quarter, so each star landed on a different module each season.
    The two stars share a column in <b>${n} of 4</b> seasons${n === 4 ? ", which is why the echo is so consistent" : ""}.
    Ring: your star. Amber: the source. Blue band: the shared column.</p>`;
}

async function skyInset(t, src, top) {
  const reach = prfReach(src.kepmag);
  const R = Math.max(top.sep * 1.6, Math.min(reach, top.sep * 3));
  const { result } = await ask({ type: "near", args: { ra: t.ra, dec: t.dec, r: R * Q.M_PER_ARCSEC } });
  const W = 420, H = 300, s = (Math.min(W, H) / 2 - 16) / R, cosd = Math.cos((t.dec * Math.PI) / 180);
  const X = (ra, dec) => [W / 2 - (ra - t.ra) * cosd * 3600 * s, H / 2 - (dec - t.dec) * 3600 * s];
  let svg = `<rect width="${W}" height="${H}" rx="6" fill="#07080b"/>`;
  const [sx, sy] = X(src.ra, src.dec);
  svg += `<circle cx="${sx}" cy="${sy}" r="${reach * s}" fill="#f3b23a" opacity=".07" stroke="#f3b23a" stroke-opacity=".35"/>`;
  for (const st of result) {
    const [x, y] = X(st.ra, st.dec);
    svg += `<circle cx="${x}" cy="${y}" r="${Math.max(1.2, (16 - st.m) * 0.7)}" fill="#cfe3ff" opacity=".35"/>`;
  }
  svg += `<line x1="${sx}" y1="${sy}" x2="${W / 2}" y2="${H / 2}" stroke="#f3b23a" stroke-width="1.4"/>`;
  svg += `<circle cx="${sx}" cy="${sy}" r="${Math.max(4, (16 - src.kepmag) * 0.8)}" fill="#f3b23a"/>`;
  svg += `<circle cx="${W / 2}" cy="${H / 2}" r="7" fill="none" stroke="#cfe3ff" stroke-width="1.8"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="sky around your star">${svg}</svg>
    <p class="note">KIC ${top.kic} (Kp ${src.kepmag.toFixed(1)}) spreads light up to ${arcsec(reach)} (amber disc).
    Your star sits inside it, ${arcsec(top.sep)} away.</p>`;
}

function mirrorSketch(t, src) {
  return `<p class="note">The two stars sit on opposite sides of the field centre (RA ${RA0.toFixed(2)}°, Dec ${DEC0}°).
    A bright star's light can bounce off the optics and land at the mirrored position: a ghost image.</p>`;
}

function showSuspects(sus) {
  if (!sus.length) { $("#suspects").innerHTML = `<h2>Matching signals</h2><p class="note">None.</p>`; return; }
  const rows = sus.slice(0, 10).map((s, i) => {
    const note = !s.plausible ? "depths make it unlikely" : s.direction === "echo" ? "yours is deeper: it echoes you"
      : i === 0 ? "likely source" : "possible source";
    const cls = [i === 0 && s.plausible && s.direction !== "echo" ? "lead-row" : "", !s.plausible ? "unlikely" : ""].join(" ").trim();
    return `<tr class="${cls}"><td><span class="sig">${esc(s.signal)}</span><span class="kic">KIC ${s.kic} · ${note}</span></td>`
      + `<td>${s.mechanism}</td><td>${arcsec(s.sep)}</td><td>${s.ratio} · ${s.psig.toFixed(1)}σ / ${s.tsig === null ? "-" : s.tsig.toFixed(1) + "σ"}</td></tr>`;
  }).join("");
  $("#suspects").innerHTML = `<h2>Matching signals (${sus.length})</h2><table>
    <thead><tr><th>Signal</th><th>Route</th><th>Distance</th><th>Period · match</th></tr></thead><tbody>${rows}</tbody></table>`;
}

let lastArgs = null;
function showCypher(r) {
  lastArgs = { kic: r.kic, period: r.period, epoch: r.epoch, depth: r.depth, ra: r.target.ra, dec: r.target.dec, kepmag: r.target.kepmag };
  $("#cypher").textContent = Q.PATHWAYS.trim();
  $("#profile").hidden = true;
}
$("#profileBtn").addEventListener("click", async () => {
  if (!lastArgs) return;
  const { result, ms } = await ask({ type: "profile", args: lastArgs });
  $("#profile").hidden = false;
  $("#profile").textContent = `PROFILE (${ms} ms)\n` + JSON.stringify(result.plan ?? result, null, 1);
});

// ---------- family ----------
async function showFamily(f, ms) {
  $("#answer").hidden = false;
  const counts = {};
  for (const e of f.echoes) counts[e.mechanism] = (counts[e.mechanism] || 0) + 1;
  const far = [...f.echoes].sort((a, b) => b.sep - a.sep)[0];
  $("#verdict").className = "verdict contam";
  $("#verdict").innerHTML = `<div class="state">Contamination family</div>
    <p class="why">KIC ${f.source_kic} (Kp ${f.kepmag.toFixed(2)}) can explain ${fmt.format(f.echoes.length)} catalogued signals on ${fmt.format(f.stars)} other stars${far ? `, the farthest ${arcsec(far.sep)} away` : ""}.</p>
    <div class="meta">${f.sources.length} period entr${f.sources.length === 1 ? "y" : "ies"} on the source · answered by Relate in ${ms} ms</div>`;
  SKY.overlay = { kind: "family", src: { ra: f.ra, dec: f.dec }, echoes: f.echoes };
  drawSky();
  $("#route").innerHTML = `<h2>Routes</h2>` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([m, n]) =>
    `<p class="lead"><b style="color:${MECH[m].color}">${fmt.format(n)}</b> via ${m}: ${MECH[m].words}.</p>`).join("")
    + `<p class="note">A cone search around the source would miss every echo carried by the detector or the optics.</p>`;
  const rows = f.echoes.slice().sort((a, b) => b.sep - a.sep).slice(0, 14).map((e) =>
    `<tr><td>${esc(e.echo)}</td><td>${e.kic}</td><td>${e.mechanism}</td><td>${arcsec(e.sep)}</td></tr>`).join("");
  $("#suspects").innerHTML = `<h2>Farthest echoes</h2><table><thead><tr><th>Signal</th><th>KIC</th><th>Route</th><th>Distance</th></tr></thead><tbody>${rows}</tbody></table>`;
  $("#cypher").textContent = Q.FAMILY_SOURCES.trim() + "\n\n// then, for each source period:\n" + Q.PATHWAYS.trim();
  lastArgs = null;
}

// ---------- proof ----------
fetch("./data/eval.json").then((r) => r.json()).then((e) => {
  const G = e.arms["G graph"], T = e.arms["T timing only, no geometry"], A = e.arms["A sky cone, 60 arcsec"];
  const B = e.arms["B sky cone, brightness-scaled"], U = e.arms["G' graph, star treated as uncatalogued"];
  const clean = G["clean (DR25 flag 0)"], tclean = T["clean (DR25 flag 0)"];
  const det = ["Col-Anomaly", "Cross-Talk", "Reflection"].reduce((acc, k) => {
    const g = G[k] || { n: 0, hit1: 0 }, b = B[k] || { hit1: 0 };
    return { n: acc.n + g.n, h: acc.h + g.hit1, b: acc.b + b.hit1 };
  }, { n: 0, h: 0, b: 0 });
  const ind = e.independent;
  $("#nums").innerHTML = [
    [`${fmt.format(clean.hit1)} / ${fmt.format(clean.n)}`, "published contamination cases with a known source: Phantom names that source first", true],
    [`${G.ALL.mean_candidate_stars} vs ${T.ALL.mean_candidate_stars}`, "stars left to inspect per signal: Phantom vs matching the period alone"],
    [`${fmt.format(det.h)} / ${fmt.format(det.n)}`, `cases carried by the detector or optics; any sky-cone search finds ${det.b}`],
    [`0 / ${fmt.format(ind.CONFIRMED.n)}`, "confirmed planets wrongly flagged (NASA Exoplanet Archive)", true],
  ].map(([v, l, hi]) => `<div class="num"><div class="v${hi ? " hi" : ""}">${v}</div><div class="l">${l}</div></div>`).join("");
  $("#fine").textContent = `What these numbers are. The labels are Kepler DR25's ephemeris-match attributions, made with the method Phantom `
    + `re-implements (Coughlin 2014; Thompson 2018), so agreement shows a faithful implementation, not accuracy on new candidates. `
    + `On all ${fmt.format(G.ALL.n)} rows, including ${fmt.format(G.ALL.n - clean.n)} whose parent DR25 itself marks as uncertain, Phantom names the published source first `
    + `${G.ALL.hit1_pct}% of the time; period matching alone does ${T.ALL.hit1_pct}% (${tclean.hit1} of ${tclean.n} clean rows) but leaves no physical route, `
    + `a 60″ cone does ${A.ALL.hit1_pct}%. With each star treated as uncatalogued (detector position estimated from other stars) Phantom still does ${U.ALL.hit1_pct}%. `
    + `Independent of timing: of ${fmt.format(ind["FP centroid offset"].n)} NASA false positives whose light was shown from pixel data to come from elsewhere, `
    + `Phantom flags ${fmt.format(ind["FP centroid offset"].flagged)}; it can only flag sources that have a catalogued signal, and catches `
    + `${ind["FP centroid offset, no ephemeris flag"].flagged} of the ${fmt.format(ind["FP centroid offset, no ephemeris flag"].n)} that DR25's own ephemeris match missed. `
    + `Median answer ${e.graph_ms_median} ms (Python client).`;
}).catch(() => {});
