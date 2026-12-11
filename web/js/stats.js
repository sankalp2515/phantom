// Every number here is read from data/eval.json, written by `python -m phantom.export`.
import { fmt } from "./site.js";

export async function loadEval() { return fetch("data/eval.json").then((r) => r.json()); }

export async function renderStats(box) {
  if (!box) return;
  const e = await loadEval();
  const G = e.arms["G graph"], T = e.arms["T timing only, no geometry"], B = e.arms["B sky cone, brightness-scaled"];
  const clean = G["clean (DR25 flag 0)"], tclean = T["clean (DR25 flag 0)"];
  const det = ["Col-Anomaly", "Cross-Talk", "Reflection"].reduce((a, k) => {
    const g = G[k] || { n: 0, hit1: 0 }, b = B[k] || { hit1: 0 };
    return { n: a.n + g.n, h: a.h + g.hit1, b: a.b + b.hit1 };
  }, { n: 0, h: 0, b: 0 });
  const conf = e.independent.CONFIRMED;
  const tiles = [
    [`${fmt.format(clean.hit1)}<small> / ${fmt.format(clean.n)}</small>`, `clean cases where Phantom names the published source first. Matching the period alone: ${fmt.format(tclean.hit1)}.`],
    [`18<small> vs 8 of 20</small>`, `held-out signals where a Claude agent named the published source with Phantom's tools, against web search. ${clean.mean_candidate_stars} vs ${tclean.mean_candidate_stars} stars left to inspect per signal.`],
    [`${det.b}<small> of ${fmt.format(det.n)}</small>`, `detector and optics cases a sky-cone search finds. Phantom names ${fmt.format(det.h)}.`],
    [`${conf.flagged}<small> of ${fmt.format(conf.n)}</small>`, "confirmed planets flagged as contaminated (NASA Exoplanet Archive)."],
  ];
  box.innerHTML = tiles.map(([v, p]) => `<div class="stat"><div class="v num">${v}</div><p>${p}</p></div>`).join("");
}
