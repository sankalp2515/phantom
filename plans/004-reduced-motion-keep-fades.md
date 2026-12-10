# 004 — Reduced motion: drop movement, keep gentle fades

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: MEDIUM
- **Category**: Accessibility
- **Estimated scope**: 1 file (web/css/site.css), ~12 lines

## Problem

The reduced-motion block forces every animation and transition to 1 ms, which also removes non-moving feedback (colour, border, opacity) and makes the hero, results and transcript snap in.

```css
/* web/css/site.css:354-357 — current */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 1ms !important; animation-delay: 0ms !important; transition-duration: 1ms !important; scroll-behavior: auto !important; }
  .msg { opacity: 1; transform: none; }
}
```

## Target

```css
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  [data-enter] > *, .answer.in, .view > .verdict.in { animation: fade 200ms ease both; animation-delay: 0ms; }
  .reveal-line > span { animation: none; }
  .btn:hover, .btn:hover .arr, a.card:hover, .btn:active, .copy:active, .pause:active, .theme:active, .examples button:active { transform: none; }
  .routes-list button[aria-pressed="true"] .sw { transform: translateY(1px); }
  .theme svg { transition: none; }
  .msg { opacity: 1; transform: none; }
  .app.busy .field::after { animation: fade 900ms ease infinite alternate; transform: none; }
}
@keyframes fade { from { opacity: 0; } }
```

Colour and border transitions keep their normal durations. The canvas and JS motion already branch on `reduced` from site.js; do not change them.

## Steps

1. Replace the block at site.css:354-357 with the target block.
2. Make sure `@keyframes fade` is defined once (add it next to `@keyframes enter`).

## Boundaries

- CSS only. Do NOT touch JS.

## Verification

- **Feel check**: DevTools > Rendering > emulate `prefers-reduced-motion: reduce`. Reload: the hero text fades in for 200 ms with no rise; buttons change colour on hover but don't move; a new result in the app fades in without sliding; no element stays invisible.
- **Done when**: the reduced-motion block no longer contains `transition-duration` or `animation-duration` on `*`.
