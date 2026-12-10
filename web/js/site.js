// Shared page behaviour: theme, nav, copy buttons, and small helpers the visuals use.
export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const fmt = new Intl.NumberFormat("en-US");
export const css = (name, el = document.documentElement) => getComputedStyle(el).getPropertyValue(name).trim();

// Run cb once the element comes near the viewport.
export function near(el, cb, margin = "300px") {
  if (!el) return;
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); cb(); }
  }, { rootMargin: margin });
  io.observe(el);
}
// Track visibility, so loops pause off screen.
export function watch(el, cb) {
  const io = new IntersectionObserver((es) => cb(es[es.length - 1].isIntersecting), { rootMargin: "80px" });
  io.observe(el);
  return io;
}
// Size a canvas to its box at device resolution; returns the 2D context in CSS pixels.
export function fit(cv) {
  const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.max(1, Math.round(r.width * d));
  cv.height = Math.max(1, Math.round(r.height * d));
  const g = cv.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0);
  return { g, w: r.width, h: r.height };
}

// ---------- theme ----------
const root = document.documentElement;
function setTheme(t, save) {
  root.dataset.theme = t;
  if (save) localStorage.setItem("phantom-theme", t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f6f7f5" : "#08090b");
  document.querySelectorAll(".theme").forEach((b) => {
    b.setAttribute("aria-label", t === "light" ? "Switch to dark theme" : "Switch to light theme");
  });
  window.dispatchEvent(new CustomEvent("themechange", { detail: t }));
}
setTheme(root.dataset.theme || "dark", false);
// the new theme spreads from the toggle like light from a source; instant without View Transitions or under reduced motion
document.querySelectorAll(".theme").forEach((b) => b.addEventListener("click", () => {
  const next = root.dataset.theme === "light" ? "dark" : "light";
  if (!document.startViewTransition || reduced) return setTheme(next, true);
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => setTheme(next, true));
  vt.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
    { duration: 500, easing: "cubic-bezier(0.23, 1, 0.32, 1)", pseudoElement: "::view-transition-new(root)" },
  )).catch(() => {});
}));

// ---------- nav ----------
const nav = document.querySelector(".nav");
if (nav) {
  const solid = () => nav.classList.toggle("solid", scrollY > 24 || nav.dataset.always === "1");
  solid();
  addEventListener("scroll", solid, { passive: true });
  const mb = nav.querySelector(".menu-btn");
  mb?.addEventListener("click", () => {
    const open = !nav.classList.contains("open");
    nav.classList.toggle("open", open);
    mb.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  });
  nav.querySelectorAll("ul a").forEach((a) => a.addEventListener("click", () => {
    nav.classList.remove("open"); mb?.setAttribute("aria-expanded", "false"); document.body.style.overflow = "";
  }));
}

// ---------- copy ----------
document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  const src = document.querySelector(b.dataset.copy);
  try {
    await navigator.clipboard.writeText(src.textContent.trim());
    const was = b.textContent; b.textContent = "Copied";
    setTimeout(() => { b.textContent = was; }, 1400);
  } catch (e) { /* clipboard blocked: the text stays selectable */ }
}));

// ---------- cypher highlighting (tiny, for the code panels) ----------
const KW = /\b(CALL|MATCH|WHERE|WITH|RETURN|UNION ALL|UNWIND|AS|AND|OR|NOT|CASE|WHEN|THEN|ELSE|END|ORDER BY|LIMIT|EXISTS|IN|DESC|count|point\.distance|point\.withinBBox|point|sqrt|abs|round|min|toInteger|collect)\b/g;
export function highlight(code, marks = []) {
  let h = code.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  h = h.replace(/(\/\/[^\n]*)/g, "\u0001$1\u0002");
  h = h.replace(/('[^']*')/g, "<span class=\"str\">$1</span>");
  h = h.replace(KW, "<span class=\"kw\">$1</span>");
  h = h.replace(/\u0001([^\u0002]*)\u0002/g, (_, c) => `<span class="com">${c.replace(/<[^>]+>/g, "")}</span>`);
  for (const m of marks) h = h.split(m).join(`<span class="hl">${m}</span>`);
  return h;
}
document.querySelectorAll("pre[data-cypher]").forEach((p) => {
  p.innerHTML = highlight(p.textContent, (p.dataset.marks || "").split("|").filter(Boolean));
});
