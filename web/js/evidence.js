// The evidence report in the page. Worked examples show the report `phantom report` wrote (data/reports/*.json, *.md),
// so the copied text is exactly the CLI's. Live checks show what the browser engine can derive with the same rules as
// phantom/report.py: per-season coverage and the next check. The full report (ruled-out signals, provenance)
// comes from the CLI command shown with it.
import { fmt } from "./site.js";

const ROUTE_PHRASE = {
  "Direct-PRF": "light spreading across the sky",
  "Col-Anomaly": "charge bleeding along a shared detector column",
  "Cross-Talk": "readout electronics leaking into the target's output",
  "Reflection": "a reflection through the optics",
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export const loadReport = (name) => Promise.all([
  fetch(`data/reports/${name}.json`).then((r) => r.json()),
  fetch(`data/reports/${name}.md`).then((r) => r.text()),
]).then(([json, md]) => ({ name, json, md }));

// position angle of star 2 seen from star 1, degrees east of north (phantom/report.py _bearing)
export function bearing(ra1, dec1, ra2, dec2) {
  const R = Math.PI / 180, r1 = ra1 * R, d1 = dec1 * R, r2 = ra2 * R, d2 = dec2 * R;
  const y = Math.sin(r2 - r1) * Math.cos(d2);
  const x = Math.cos(d1) * Math.sin(d2) - Math.sin(d1) * Math.cos(d2) * Math.cos(r2 - r1);
  return Math.round(((Math.atan2(y, x) / R) % 360 + 360) % 360);
}

export function coverage(target) {
  const by = new Map(target.positions.map((p) => [p.season, p]));
  return [0, 1, 2, 3].map((s) => {
    const p = by.get(s);
    if (!p) return { season: s, status: "none" };
    return { season: s, status: p.estimated ? "estimated" : "measured", module: p.module, output: p.output, row: Math.round(p.row), col: Math.round(p.col) };
  });
}
export const topSource = (r) => r.suspects.find((s) => (s.direction === "source" || s.direction === "unknown") && s.plausible) || null;

// phantom/report.py _next_checks, line for line
export function nextChecks(r, top, cov, pa) {
  const v = r.verdict, t = r.target;
  if (v === "contamination suspected" && top) {
    const name = `KIC ${top.kic}`;
    if (top.mechanism === "Direct-PRF") return [
      `Reconstruct in-transit difference images from the target pixel files (or measure the centroid shift). If ${name} is the source, the in-transit light moves toward it: position angle ${pa} deg, ${top.sep.toFixed(0)}" away.`,
      `Fold ${name}'s light curve on the candidate's period and epoch; check whether the candidate's dip is a scaled copy of its eclipse, including any out-of-eclipse variation.`,
      "Only if both checks fail to implicate it: proceed to follow-up of the target itself."];
    if (top.mechanism === "Col-Anomaly" || top.mechanism === "Cross-Talk") {
      const shared = [...new Set(top.routes.filter((x) => x.via === "column").map((x) => x.season))].sort();
      const seasons = shared.join(", ");
      const checks = [
        `Check the target pixels at ${name}'s eclipse times. It is ${top.sep.toFixed(0)}" away, outside the target's aperture, so a centroid shift will not point at it; look for the dip lying along the shared detector column (seasons ${seasons}) rather than centred on the target.`,
        `Fold ${name}'s light curve on the candidate's period and epoch and compare eclipse shape and duration with the candidate's dip.`];
      checks.push(shared.length < cov.filter((c) => c.status !== "none").length
        ? `Compare the dip depth season by season: a detector echo should appear only in the seasons where the stars share a column (${seasons}).`
        : "The stars share a column in every season with a position, so a season-by-season depth comparison cannot separate the two explanations here.");
      return checks;
    }
    return [`Check the target pixel files for a ghost image of ${name} (mirrored through the field centre); fold ${name}'s light curve on the candidate's ephemeris and compare shapes.`];
  }
  if (v === "insufficient evidence" && !t.positions.length) return [
    "Phantom has no Kepler detector position for this star, so detector routes were not tested (sky and optics routes were). Confirm the star was on Kepler's silicon (coordinates, Kepler field). For a TESS target, Phantom does not apply: use pixel-level source localisation and a nearby-star check instead."];
  if (v === "insufficient evidence" && top) return [
    `Supply the transit epoch. The period alone matches ${top.signal} on KIC ${top.kic} via ${ROUTE_PHRASE[top.mechanism] || top.mechanism}; the epoch decides whether it is the source.`];
  if (v === "insufficient evidence" && r.why.includes("already catalogued on KIC")) return [
    "Supply the transit epoch. The period matches a signal already catalogued on this star; the epoch decides whether this is that event or a new one at the same period."];
  if (v === "conflicting evidence") return [
    "A matching signal exists on a star that can reach this one, but the depths make it an unlikely source. Check both catalogued depths (dilution, mis-assigned depth), then run a centroid or difference-image test before follow-up."];
  if (v === "known signal") return ["This period is already catalogued on the same star. Compare your fit with that catalogue entry before treating it as new."];
  const checks = ["No catalogued star with a route to this one shares the period and epoch. The remaining risk is a neighbour with no catalogued signal: check the target pixel files (centroid or difference image) for light from neighbours within the aperture."];
  if (cov.some((c) => c.status === "estimated")) checks.push("Detector positions were estimated; if the star lies near a CCD edge, confirm its module and output from the pixel files before relying on the detector-route result.");
  checks.push("Then a statistical false-positive assessment; ask for telescope time only after both.");
  return checks;
}

// the CLI command that writes the full report for these inputs
export function command(r, a) {
  if (r.signal && a?.signal) return `phantom report --signal ${r.signal}`;
  const p = ["phantom report"];
  if (a?.kic) p.push(`--kic ${a.kic}`);
  if (a?.period) p.push(`--period ${a.period}`);
  if (a?.epochInput !== null && a?.epochInput !== undefined) p.push(`--epoch ${a.epochInput}`);
  if (a?.depthPpm) p.push(`--depth ${a.depthPpm}`);
  if (a?.ra !== null && a?.ra !== undefined) p.push(`--ra ${a.ra} --dec ${a.dec}`);
  if (a?.kepmag) p.push(`--kepmag ${a.kepmag}`);
  return p.join(" ");
}

function seasonCells(cov) {
  return cov.map((c) => `<li class="cov ${c.status}"><b>Season ${c.season}</b><span>${c.status === "none" ? "no position" : `${c.status} · mod ${c.module}`}</span></li>`).join("");
}

// Render the evidence panel. rep = bundled report (or null); live = { r, cov, checks, cmd } from the browser result.
export function renderEvidence(box, { rep, live }) {
  const j = rep?.json;
  const checks = j ? j.next_checks : live.checks;
  const cov = j ? j.coverage.seasons : live.cov;
  const routes = j ? j.coverage.routes_checked : null;
  const detectorLine = routes?.find((x) => x.startsWith("detector")) || (cov.every((c) => c.status === "none") ? "detector: not tested (no position in any season)" : null);
  let html = `<div class="ev-next"><h3>Next check before you commit telescope time</h3><ol>${checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
    ${rep?.evidence?.done ? `<p class="ev-done">${esc(rep.evidence.done)}</p>` : ""}
    ${rep?.evidence ? `<p class="ev-link"><a class="line" href="${rep.evidence.href}">${esc(rep.evidence.label)}</a></p>` : ""}</div>
    <div class="ev-grid">
      <div><h3>Coverage</h3><ul class="covs">${seasonCells(cov)}</ul>${detectorLine && detectorLine.includes("not tested") ? `<p class="note mono">${esc(detectorLine)}</p>` : ""}</div>`;
  if (j) {
    const ro = j.same_clock_ruled_out;
    html += `<div><h3>Same-period signals ruled out <span class="count num">${ro.total}</span></h3>${ro.shown.length
      ? `<ul class="ruled">${ro.shown.map((x) => `<li><span class="sig">${esc(x.signal)}</span> <span class="kic">KIC ${x.kic} · ${fmt.format(Math.round(x.sep))}″</span><span class="why">${esc(x.ruled_out_because)}</span></li>`).join("")}</ul>`
      : `<p class="note">No other catalogued signal lies within ${ro.window_sigma} sigma of this period (${ro.harmonics}).</p>`}</div>`;
  } else {
    html += `<div><h3>Full report</h3><p class="note">Ruled-out signals, uncertainty and provenance come from the CLI, for these exact inputs:</p>
      <div class="cmd-line"><code data-cmd>${esc(live.cmd)}</code><button class="copy" type="button" data-copy-cmd>Copy</button></div></div>`;
  }
  html += `</div>`;
  if (j) {
    html += `<details class="ev-unc"><summary>Uncertainty</summary><ul>${j.uncertainty.map((u) => `<li>${esc(u)}</li>`).join("")}</ul></details>
      <div class="ev-foot"><span class="mono">graph sha256 ${esc(j.provenance.graph.sha256_16)} · ${fmt.format(j.provenance.graph.stars)} stars · ${fmt.format(j.provenance.graph.signals)} signals</span>
        <span class="ev-actions"><button class="btn sm" type="button" data-copy-report>Copy report</button>
        <a class="btn sm" data-download download="phantom-report-${esc(rep.name)}.md">Download report (.md)</a></span></div>`;
  }
  box.innerHTML = html;
  box.hidden = false;
  if (j) {
    const blob = URL.createObjectURL(new Blob([rep.md], { type: "text/markdown" }));
    box.querySelector("[data-download]").href = blob;
    box.querySelector("[data-copy-report]").addEventListener("click", (e) => copy(e.currentTarget, rep.md));
  } else {
    box.querySelector("[data-copy-cmd]").addEventListener("click", (e) => copy(e.currentTarget, live.cmd));
  }
}
async function copy(btn, text) {
  try { await navigator.clipboard.writeText(text); const was = btn.textContent; btn.textContent = "Copied"; setTimeout(() => { btn.textContent = was; }, 1400); }
  catch (e) { /* clipboard blocked: the download still works */ }
}
