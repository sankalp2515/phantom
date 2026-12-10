# 007 — Draw the route on the sky map when a result arrives

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: LOW
- **Category**: Missed opportunity
- **Estimated scope**: 1 file (web/js/app.js), ~25 lines

## Problem

When a check returns, the lines from the suspect stars to your star appear on the sky map all at once (web/js/app.js `drawSky`, the `o.kind === "vet"` branch). The map is the one place that explains *where the light came from*, and it teleports.

## Target

On a new result, the overlay draws in: each route line grows from its source star to your star over 450 ms with `cubic-bezier(0.23, 1, 0.32, 1)` (sampled in JS as `1 - Math.pow(1 - p, 4)`), the lead route first and the others 40 ms apart; the source dot appears when its line starts. Theme changes and resizes redraw the finished state instantly. Under `reduced` (from site.js), draw the finished state at once.

## Steps

1. In app.js add `let reveal = 1, revealStart = 0;`. In `showVet` and `showFamily`, just before `drawSky()`, set `reveal = reduced ? 1 : 0; revealStart = performance.now();` and call a new `animateSky()` instead of `drawSky()`.
2. `animateSky()`: `reveal = Math.min(1, (performance.now() - revealStart) / 450 + 0)`; call `drawSky()`; if the latest line's progress < 1, `requestAnimationFrame(animateSky)`.
3. In `drawSky`, for suspect `i`, compute `p = ease(clamp((elapsed - i * 40) / 450))` and draw the line from source to `source + (target - source) * p` (for the Reflection polyline, the first half of `p` covers source→centre, the second half centre→target). Skip the source dot while `p === 0`.
4. Make `drawSky` cache `fit()` and colours like plan 001, so the 450 ms draw does not reallocate the canvas each frame.

## Boundaries

- Do NOT change verdict logic, the legend, or the star layer.

## Verification

- **Feel check**: run the KOI-3132.01 example: the orange source dot appears 132″ from the ringed star and a line grows from it into the ring; with the RR Lyrae family example, echo lines fan out from the source star. At 10% playback the lead line starts first. With reduced motion, lines appear at once.
- **Done when**: a new result draws its routes in under half a second, and re-themes redraw instantly.
