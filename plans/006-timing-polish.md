# 006 — Timing polish: theme icon, press, hero headline, dead CSS

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: LOW
- **Category**: Easing & duration
- **Estimated scope**: 1 file (web/css/site.css), 5 lines

## Problem

```css
/* site.css:145 — the theme icon rotates for 700 ms, far past the 300 ms UI budget */
.theme svg { width: 18px; height: 18px; transition: transform var(--t-slow) var(--ease-out); }
/* site.css:158 — press feedback at 60 ms is below the 100–160 ms range and reads as a flicker */
.btn:active { transform: translateY(0) scale(.97); transition-duration: 60ms; }
/* site.css:342 + 348 — the hero h1 is the first child of [data-enter], so it fades and rises 14 px
   while its own lines also rise from 105%: two motions on one headline */
[data-enter] > * { animation: enter 900ms var(--ease-out) both; }
.reveal-line > span { display: block; animation: rise 1000ms var(--ease-out) both; }
/* site.css:259 — .bar styles with a 1100 ms transition; no .bar element exists on any page */
```

## Target

```css
.theme svg { width: 18px; height: 18px; transition: transform 300ms var(--ease-out); }
.btn:active { transform: translateY(0) scale(.97); transition-duration: 120ms; }
[data-enter] > h1 { animation: none; }
```
and delete the `.bars`, `.bar`, `.bar span.t`, `.bar span.t i`, `.bar.us ...` rules (site.css:256-262 area) and the `.bar` rule inside the 600px media query.

## Steps

1. Edit line 145 and line 158 as above.
2. Add `[data-enter] > h1 { animation: none; }` right after line 346.
3. Delete the dead `.bar*` rules. Check first: `grep -n 'class="bar' web/*.html web/js/*.js` must return nothing for `bar ` or `bars` (note: `bar-top` is a different class and stays).

## Verification

- **Feel check**: hero headline lines rise once, cleanly, with no extra drift of the whole block. Theme icon turns in about a third of a second. Pressing a button shows a visible but quick squeeze.
- **Done when**: no `--t-slow` remains on the theme icon and no `.bar ` selector remains.
