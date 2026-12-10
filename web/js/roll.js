// The dealt moment: Kepler rolls a quarter turn each season. Scroll turns the focal plane under two
// fixed stars (KIC 2711606 and KIC 3339563, 1,990" apart). A different module lies under them each
// season, yet they share a column every time: the route only the detector graph can see.
import { reduced } from "./site.js";
import { MODULES } from "./routes.js";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

export async function mountRoll(section) {
  const { routes } = await fetch("data/routes.json").then((r) => r.json());
  const ex = routes.find((r) => r.via === "column");
  const T = ex.target.seasons, S = ex.source.seasons;
  const svg = section.querySelector(".plane svg");
  const cells = [...section.querySelectorAll(".seasons-nav div")];
  cells.forEach((c, i) => {
    c.querySelector("[data-mod]").textContent = T[i].module;
    c.querySelector("[data-col]").textContent = T[i].col;
  });

  const cell = 184, gap = 12, off = (1000 - (5 * cell + 4 * gap)) / 2;
  const pos = (r, c) => [off + c * (cell + gap), off + r * (cell + gap)];
  const plane = el("g", { class: "rot" }, svg);
  plane.style.transformOrigin = "500px 500px";
  const modRects = new Map(), labels = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const m = MODULES[r][c]; if (!m) continue;
    const [x, y] = pos(r, c);
    const grp = el("g", {}, plane);
    const rect = el("rect", { x, y, width: cell, height: cell, rx: 3, style: "fill:var(--bg-3);stroke:var(--line);transition:fill .5s" }, grp);
    el("path", { d: `M${x + cell / 2} ${y}V${y + cell}M${x} ${y + cell / 2}H${x + cell}`, style: "stroke:var(--line);fill:none" }, grp);
    const t = el("text", { x: x + cell / 2, y: y + cell / 2 + 9, "text-anchor": "middle",
      style: "font:600 26px var(--f-display);fill:var(--ink-3);transform-box:fill-box;transform-origin:center" }, grp);
    t.textContent = m;
    modRects.set(m, rect); labels.push(t);
  }
  // module 2 sits at row 0, col 1: place both stars inside it by output quadrant, column and row
  const [mx, my] = pos(0, 1);
  const q = { 1: [0, 0], 2: [1, 0], 3: [1, 1], 4: [0, 1] };
  const place = (p) => {
    const [qx, qy] = q[p.output] || [0, 0];
    return [mx + qx * cell / 2 + (p.col / 1132) * cell / 2, my + qy * cell / 2 + (1 - p.row / 1070) * cell / 2];
  };
  const [tx, ty] = place(T[0]), [sx, sy] = place(S[0]);
  const sky = el("g", {}, svg);
  el("rect", { x: tx - 5, y: my + 4, width: 10, height: cell - 8, style: "fill:var(--r-col);opacity:.22" }, sky);
  el("line", { x1: sx, y1: sy, x2: tx, y2: ty, style: "stroke:var(--r-col);stroke-width:3" }, sky);
  el("circle", { cx: sx, cy: sy, r: 9, style: "fill:var(--src)" }, sky);
  el("circle", { cx: tx, cy: ty, r: 12, style: "fill:none;stroke:var(--ink);stroke-width:3" }, sky);
  const tl = el("text", { x: tx + 20, y: ty + 7, style: "font:500 19px var(--f-mono);fill:var(--ink)" }, sky); tl.textContent = "KIC 2711606";
  const sl = el("text", { x: sx + 18, y: sy + 7, style: "font:500 19px var(--f-mono);fill:var(--src)" }, sky); sl.textContent = "KIC 3339563";

  let shown = -1;
  function set(angle) {
    plane.style.transform = `rotate(${angle}deg)`;
    labels.forEach((t) => { t.style.transform = `rotate(${-angle}deg)`; });
    const s = Math.max(0, Math.min(3, Math.round(angle / 90)));
    const settled = Math.abs(angle - s * 90) < 12;
    if (s !== shown || settled !== section._settled) {
      shown = s; section._settled = settled;
      cells.forEach((c, i) => c.classList.toggle("on", i === s));
      modRects.forEach((r, m) => { r.style.fill = m === T[s].module && settled ? "color-mix(in srgb, var(--accent) 38%, var(--bg-3))" : "var(--bg-3)"; });
    }
  }
  const smooth = (x) => x * x * (3 - 2 * x);
  function onScroll() {
    const r = section.getBoundingClientRect(), span = r.height - innerHeight;
    const p = Math.max(0, Math.min(1, -r.top / Math.max(1, span)));
    const s = p * 3.6 - 0.3, i = Math.max(0, Math.min(3, Math.floor(s))), f = Math.max(0, Math.min(1, s - i));
    const angle = reduced ? Math.round(Math.max(0, Math.min(3, s))) * 90
      : Math.min(270, Math.max(0, i * 90 + 90 * smooth(Math.max(0, Math.min(1, (f - 0.35) / 0.4)))));
    set(angle);
  }
  let ticking = false;
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onScroll(); }); } }, { passive: true });
  onScroll();
}
