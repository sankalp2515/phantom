# 001 — Stop resizing canvases and reading styles on every animation frame

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: HIGH
- **Category**: Performance
- **Estimated scope**: 4 files (web/js/routes.js, curve.js, word.js, sky.js), ~60 lines

## Problem

Every animation frame re-sizes the canvas and reads computed styles. `fit()` (web/js/site.js) calls `getBoundingClientRect()` (forces layout) and assigns `canvas.width/height` (reallocates and clears the backing store). `css()` calls `getComputedStyle()` (forces style recalc). Doing this at 60–120 fps drops frames, most visibly on the routes loop, which runs for as long as it is on screen.

```js
/* web/js/routes.js:25-30 — current, runs every frame */
function draw(now) {
  const { g, w } = fit(cv);
  const ink = css("--ink"), ink3 = css("--ink-3"), line = css("--line"), line2 = css("--line-2"), bg3 = css("--bg-3");
  const col = { sky: css("--r-sky"), optics: css("--r-optics"), column: css("--r-col") };
  const mono = css("--f-mono");
```
```js
/* web/js/routes.js:117 — inside label(), several times per frame */
g.fillStyle = css("--bg"); g.globalAlpha *= 0.85; g.fillRect(...); g.globalAlpha = g.globalAlpha / 0.85;
```
```js
/* web/js/curve.js:13-14 and :71 — fit() per frame; progress is frame-count based */
function draw() { const { g, w, h } = fit(cv); ...
function tick() { t += 1 / 75; const more = draw(); raf = more ? requestAnimationFrame(tick) : 0; }
```
```js
/* web/js/word.js:12-13 and :48 — same pattern */
const tick = () => { t = Math.min(1, t + 1 / 80); draw(); raf = t < 1 ? requestAnimationFrame(tick) : 0; };
```
```js
/* web/js/sky.js:85,92,125,141 — 8 css() reads per frame in drawLens(); enterT += 1/70 per frame; lens lerp 0.14 per frame */
```

The per-frame increments (`1/75`, `1/80`, `1/70`, lerp `0.14`) also make the animations run twice as fast on 120 Hz screens.

## Target

- Each module keeps `{ g, w, h }` in a closure variable set by `fit(cv)` only (a) at mount, (b) in its ResizeObserver callback, (c) on `themechange`. `draw()` reuses it and starts with `g.clearRect(0, 0, w, h)`.
- Each module keeps a `C` object of colours read once with `css()` at mount and on `themechange`. `draw()` reads only `C.*`.
- Progress is time-based: `t = Math.min(1, (now - start) / DURATION)` with DURATION = 1700 ms (curve points, then 1300 ms more for the fit line: total `t` range 0..2 becomes `elapsed / 1500`), 1300 ms for word.js, 1200 ms for the sky entrance. Lens smoothing: `const k = 1 - Math.pow(1 - 0.14, dt / 16.67)` where `dt` is the ms since the previous frame.
- The label background in routes.js uses `g.save()` / `g.restore()` instead of multiplying and dividing `globalAlpha`.

## Repo conventions to follow

- Helpers live in `web/js/site.js` (`css`, `fit`, `watch`, `near`, `reduced`). Do not add new helpers there; keep caches local to each module.
- Theme changes are announced with `window` event `themechange` (site.js `setTheme`).

## Steps

1. routes.js: add `let S = null, C = null;` above `draw`. Add `function measure() { S = fit(cv); }` and `function colours() { C = { ink: css("--ink"), ink3: css("--ink-3"), line: css("--line"), line2: css("--line-2"), bg3: css("--bg-3"), bg: css("--bg"), sky: css("--r-sky"), optics: css("--r-optics"), column: css("--r-col"), mono: css("--f-mono") }; }`. Call both once before the first `still()`. In `draw`, replace the `fit`/`css` lines with `const { g, w } = S; g.clearRect(0, 0, w, w);` and read colours from `C`. Change `label()` to use `C.bg` and wrap its background fill in `g.save(); g.globalAlpha *= 0.85; ...; g.restore();`. ResizeObserver callback: `measure();` then redraw (still or next frame). themechange: `colours();` then redraw.
2. curve.js: same pattern (`S`, `C` with ink, ink3, line, fit, f-mono). Replace `tick` with a time-based one: store `start = performance.now()` when the animation starts (and in `replay`), `t = (now - start) / 1500` capped at 2.
3. word.js: same pattern. Time-based `t = Math.min(1, (now - start) / 1300)`.
4. sky.js: cache `C` (star, ink, ink3, src, bg2, mono) at layout and on themechange; replace all `css()` calls inside `frame()`/`drawLens()`. Make the entrance time-based (1200 ms) and the lens lerp frame-rate independent as above.

## Boundaries

- Do NOT change what is drawn, colours, sizes or the copy on canvases.
- Do NOT touch roll.js, app.js, agent.js or CSS.
- If the code differs from the excerpts (drift since 411a968), STOP and report.

## Verification

- **Mechanical**: `node --check web/js/routes.js` (and the other three files) passes; the page loads with no console errors.
- **Feel check**: open index.html, DevTools > Performance, record 5 s with the routes section on screen: no "Recalculate Style" or "Layout" entries inside each animation frame; frames stay under 16 ms. Switch the theme: every canvas redraws in the new colours. Resize the window: canvases stay sharp and correctly sized. On a 120 Hz display (or with the Rendering panel's frame rate), the light curve takes about 2.6 s total.
- **Done when**: no `fit(` or `css(` call remains inside any per-frame function in the four files.
