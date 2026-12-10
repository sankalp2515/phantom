# 005 — Make the result entrance fit how often it fires

- **Status**: DONE
- **Commit**: 411a968
- **Severity**: MEDIUM
- **Category**: Purpose & frequency
- **Estimated scope**: 1 file (web/css/site.css), 2 lines

## Problem

Every check replays a 500 ms, 14 px slide-up on the verdict and the answer panel. People click through the worked examples quickly (tens of times in a session), and each click blanks the result to opacity 0 and slides it again.

```css
/* web/css/site.css:451 and :521 — current */
.answer.in { animation: enter 500ms var(--ease-out) both; }
.view > .verdict.in { animation: enter 500ms var(--ease-out) both; }
```

## Target

A short settle that says "this is new" without hiding the content: 180 ms, 4 px, starting at 0.4 opacity.

```css
.answer.in, .view > .verdict.in { animation: settle 180ms cubic-bezier(0.23, 1, 0.32, 1) both; }
@keyframes settle { from { opacity: .4; transform: translateY(4px); } }
```

## Steps

1. Replace the two rules at site.css:451 and :521 with the single target rule (keep it where line 451 is; delete line 521).
2. Add `@keyframes settle` next to the other keyframes.

## Boundaries

- Do NOT change app.js (it already restarts the class with a reflow, which is correct for a new result).

## Verification

- **Feel check**: on app.html click the four worked examples in quick succession: the verdict never flashes empty; each new result settles in under a fifth of a second.
- **Done when**: no 500 ms animation remains on `.answer` or `.verdict`.
