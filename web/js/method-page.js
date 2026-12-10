import { fmt, highlight } from "./site.js";
import * as Q from "../queries.js";
import { loadEval } from "./stats.js";

document.querySelector("[data-pathways]").innerHTML = highlight(Q.PATHWAYS.trim(), ["-[:NEXT]-{0,5}"]);

loadEval().then((e) => {
  const cols = [["ALL", "All 1,859"], ["clean (DR25 flag 0)", "Clean 1,567"], ["Direct-PRF", "Sky"], ["Col-Anomaly", "Column"], ["Cross-Talk", "Cross-talk"], ["Reflection", "Optics"]];
  const names = {
    "G graph": "Phantom (graph)", "G' graph, star treated as uncatalogued": "Phantom, position estimated",
    "T timing only, no geometry": "Period and timing only", "B sky cone, brightness-scaled": "Sky cone, brightness-scaled",
    "A sky cone, 60 arcsec": "Sky cone, 60″",
  };
  const pct = (a, k) => (a[k] ? `${a[k].hit1_pct.toFixed(1)}%` : "–");
  const head = `<thead><tr><th>Named the published source first</th>${cols.map(([, l]) => `<th>${l}</th>`).join("")}<th>Stars to check</th></tr></thead>`;
  const body = Object.entries(e.arms).map(([k, a]) => `<tr class="${k === "G graph" ? "us" : ""}"><td>${names[k] || k}</td>${cols.map(([c]) => `<td>${pct(a, c)}</td>`).join("")}<td>${a.ALL.mean_candidate_stars}</td></tr>`).join("");
  document.querySelector("[data-arms]").innerHTML = head + `<tbody>${body}</tbody>`;
  const i = e.independent;
  document.querySelector("[data-independent]").innerHTML = [
    [i.CONFIRMED, "confirmed planets flagged as contaminated"],
    [i["FP centroid offset"], "false positives whose light pixel data place elsewhere, flagged"],
    [i["FP centroid offset, no ephemeris flag"], "of those that DR25's ephemeris match missed, flagged"],
    [i.CANDIDATE, "current candidates flagged: KOI-3132.01"],
  ].map(([x, l]) => `<div class="stat"><div class="v num">${fmt.format(x.flagged)}<small> of ${fmt.format(x.n)}</small></div><p>${l}</p></div>`).join("");
});
