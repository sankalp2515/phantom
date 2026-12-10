import "./site.js";
import { mountCurve } from "./curve.js";

mountCurve(document.querySelector("[data-strip]"), { axes: false, bars: false });
const c = mountCurve(document.querySelector("[data-curve]"), { show: { koi: true, binary: true, planet: false } });
document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => {
  const on = b.getAttribute("aria-pressed") !== "true";
  b.setAttribute("aria-pressed", String(on));
  c.set({ [b.dataset.show]: on });
}));
document.querySelector("[data-replay]").addEventListener("click", () => c.replay());

// the detector route for this pair, season by season (real positions from the snapshot)
const box = document.querySelector("[data-case-seasons]");
fetch("data/routes.json").then((r) => r.json()).then(({ routes }) => {
  const ex = routes.find((r) => r.via === "sky");
  const W = 150, H = 140, cols = 1132, rows = 1070;
  box.innerHTML = [0, 1, 2, 3].map((s) => {
    const t = ex.target.seasons.find((p) => p.season === s), b = ex.source.seasons.find((p) => p.season === s);
    const x = (c) => 6 + (c / cols) * (W - 12), y = (r) => H - 6 - (r / rows) * (H - 12);
    const svg = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" style="fill:var(--bg);stroke:var(--line-2)"/>
      <rect x="${x(t.col) - 2.5}" y="4" width="5" height="${H - 8}" style="fill:var(--r-col);opacity:.22"/>
      <line x1="${x(b.col)}" y1="${y(b.row)}" x2="${x(t.col)}" y2="${y(t.row)}" style="stroke:var(--r-col);stroke-width:1.8"/>
      <circle cx="${x(b.col)}" cy="${y(b.row)}" r="4.5" style="fill:var(--src)"/>
      <circle cx="${x(t.col)}" cy="${y(t.row)}" r="5" style="fill:none;stroke:var(--ink);stroke-width:1.8"/>`;
    return `<figure class="season hit"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Season ${s}: module ${t.module}, columns ${t.col} and ${b.col}">${svg}</svg>
      <span>Season ${s} · module ${t.module}<br>col ${t.col} / ${b.col} · ${Math.abs(t.row - b.row)} rows</span></figure>`;
  }).join("");
});
