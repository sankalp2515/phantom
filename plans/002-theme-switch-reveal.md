# 002 — Make the theme switch one coherent change: a reveal from the toggle

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: MEDIUM
- **Category**: Cohesion & tokens (plus a missed opportunity)
- **Estimated scope**: 2 files (web/js/site.js, web/css/site.css), ~25 lines

## Problem

Switching the theme fades only the `body` background and colour over 260 ms, while panels, borders and every canvas snap instantly. For a quarter second both themes are visible at once.

```css
/* web/css/site.css:93 — current */
transition: background-color var(--t-mid) var(--ease-out), color var(--t-mid) var(--ease-out);
```
```js
/* web/js/site.js:47-49 — current */
document.querySelectorAll(".theme").forEach((b) => b.addEventListener("click", () => {
  setTheme(root.dataset.theme === "light" ? "dark" : "light", true);
}));
```

## Target

The new theme spreads as a circle of light from the toggle button over the old one: a View Transition with a `clip-path` circle, 500 ms `cubic-bezier(0.23, 1, 0.32, 1)`. A rare action with a brand-true metaphor (light spreading from a source). Without View Transition support, or under reduced motion, the switch is instant.

```js
b.addEventListener("click", () => {
  const next = root.dataset.theme === "light" ? "dark" : "light";
  if (!document.startViewTransition || reduced) return setTheme(next, true);
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => setTheme(next, true));
  vt.ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
    { duration: 500, easing: "cubic-bezier(0.23, 1, 0.32, 1)", pseudoElement: "::view-transition-new(root)" }));
});
```
```css
::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
```

## Repo conventions to follow

- `reduced` is exported from `web/js/site.js` (line 2); it is already in scope in that file.
- `setTheme` dispatches `themechange`, which redraws canvases synchronously inside the transition callback, so the new snapshot already has redrawn canvases.

## Steps

1. web/css/site.css:93: delete the `transition:` line from the `body` rule.
2. web/css/site.css: append the two `::view-transition-*` rules above.
3. web/js/site.js: replace the click handler with the target code.

## Boundaries

- Do NOT change theme colours or `setTheme`'s other behaviour.
- Do NOT animate anything else during the switch.

## Verification

- **Mechanical**: `node --check web/js/site.js`.
- **Feel check**: click the toggle at the top right. A circle of the new theme grows from the button and covers the page in about half a second, with no moment where panels and background disagree. In DevTools > Animations at 10%, confirm the canvases inside the circle are already in the new colours. Click it twice quickly: the second switch works (it may cut the first short). With reduced motion on, the switch is instant.
- **Done when**: the theme change shows one consistent state at all times.
