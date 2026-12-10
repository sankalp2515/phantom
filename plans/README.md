# Animation plans

From the improve-animations audit of web/ at commit 411a968.

| # | Plan | Severity | Status |
|---|---|---|---|
| 001 | Stop resizing canvases and reading styles every frame | HIGH | DONE |
| 002 | Theme switch as one reveal from the toggle | MEDIUM | DONE |
| 003 | Gate hover movement to real pointers | MEDIUM | DONE |
| 004 | Reduced motion: drop movement, keep fades | MEDIUM | DONE |
| 005 | Result entrance fit for how often it fires | MEDIUM | DONE |
| 006 | Timing polish (icon, press, headline, dead CSS) | LOW | DONE |
| 007 | Draw the route on the sky map on a result | LOW | DONE |

Order: 001 → 003 → 006 → 004 (004's selectors assume 003 and 006 are in) → 005 → 002 → 007 (007 reuses 001's caching pattern).
