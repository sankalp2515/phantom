# Evaluation: the whole product, end to end

Run on 2026-12-10 on branch `product-complete` (from `main` at 8ccc510), Windows 11, Chromium headless from Playwright 1.61, Python 3.12, `relate-db` 1.6.0, `@relate/relate-wasm` 1.6.0.

Phantom ships on three surfaces: the website (Relate WASM in the browser), the CLI and the MCP server. All three run the same Cypher. This page records what was checked on each surface, what failed and was fixed, and what is still untested.

## Results

| Surface | How it was checked | Result |
|---|---|---|
| Science and CLI | `pytest` (unit, verdict guards, evidence report, CLI, MCP parity, Node browser-engine parity, TESS, TESS browser parity) | 48 passed, 0 skipped |
| CLI commands in the README | Run one by one | Same verdicts as the bundled reports and the site |
| MCP server | stdio client: list tools, call each one, send a bad id | 5 tools, all marked read-only; verdicts match; a bad id returns `No signal NOPE-1` |
| Website | Playwright, `tests/e2e` (38 checks, 9 of them TESS) | 38 passed, about 6 minutes |

## What the browser suite checks

Every check runs the live site against the real Relate WASM engine. Nothing is mocked.

**Browser and CLI give the same answers.** Each worked example (KOI-3132.01, 002711606-01, KIC 5689121, Kepler-10 b, period only, outside the field) is opened from its link. Four things are compared with the report that `phantom report` wrote for the same inputs (`web/data/reports/`):

- the verdict;
- the graph walk's list of ruled-out look-alikes, against the report's "same clock, ruled out" list (same names, same total);
- the suspected source in the report, which must be a suspect node in the walk;
- the graph checksum shown in the evidence panel.

The RR Lyrae family view finds 336 echoes, the same count as `phantom family --kic 7198959`.

**The judge's workflow.**
- A judge types a candidate. KIC 5689121 has no catalogued signal, so it is not a node yet. The site asks for RA, Dec and Kp, and once they are typed it gives the report's verdict.
- The page URL then encodes those inputs, and reopening it reproduces the answer.
- A `?signal=KOI-72.01` link opens on a known signal.
- Kepler-10 b with its catalogued transit time is a known signal. Shifting the epoch by 0.42 d gives "no known conflict detected": the epoch decides the answer.
- A missing period, a missing star, or an unknown signal id each gets a plain explanation, and no graph is drawn.

**The graph walk.**
- Its lanes follow the star's detector coverage: four lanes for a four-season star, none for a star outside the field.
- Hovering a node shows its properties as Relate returned them.
- The three views (Graph walk, Around the star, Kepler field) switch, Replay restarts the build, and the canvas actually has pixels drawn on it in each view.

**Engine and storage.** The page builds all 19,803 stars, 48,790 signals and 23,155 columns. In a persistent browser profile, the first visit saves the graph in OPFS ("saved in this browser"), and the second opens it from there ("opened from cache").

**Themes, motion, layout, access.**
- In light and dark, the walk uses the theme's palette, and switching themes with a walk on screen redraws it.
- With reduced motion, the walk draws its final state at once.
- At 375, 768 and 1024 px there is no horizontal overflow, and the view bar stays on screen.
- Every visible control has a name, the view buttons work from the keyboard, and the walk canvas carries a text summary (stars reached, signals, matches, look-alikes ruled out).
- All four pages load with no console errors and no failed requests other than Google Fonts.

Screenshots from the run are in `eval/e2e/` (dark, light, around the star, Kepler field, and 375, 768 and 1024 px).

## TESS tab

TESS candidates get a second Relate store in the browser, built once from `web/data/tess.json.gz` (12,288 stars and 16,832 signals: every ExoFOP TOI and the Gaia DR3 eclipsing binaries within 3′ of one), saved in OPFS under a name derived from the file's SHA-256. It uses its own `:Star`/`:Signal` labels, so it never touches the Kepler graph. `web/tess.js` runs the Cypher shipped inside that file and ports the Python verdict rules, including Python's float formatting, so the explanation text matches.

- **Engine parity** (`tests/test_tess_parity.py`, Node + Relate WASM vs `phantom.tess`): 726 inputs, all identical in verdict, explanation, next check and every match field (separation, period ratio, period and timing sigma, residual, needed depth, plausibility). The inputs are every TOI whose verdict is not "no known conflict detected", 400 random TOIs, two position-mode inputs and an unknown TOI.
- **Browser checks:** six worked TOIs give the CLI's verdict and lead match. TOI-3063.01 and TOI-4870.01 are contamination suspected, TOI-3142.01 an eclipsing binary at this position, TOI-1832.01 the same signal as TOI-4044.01, TOI-3064.01 insufficient evidence (a 1:4 alias) and TOI-700.01 no known conflict. A typed TOI without the `TOI-` prefix works, and its link reproduces the answer. Position mode explains a BTJD given where a full BJD is needed, and a missing Dec. Switching from a TESS answer to a Kepler one restores the graph walk.
- **The map** shows every star the point index returned within 3′, then zooms to one 21″ TESS pixel around the target, where the matching binary sits, with the depth it would need and the depth Gaia measured.

Build time in headless Chromium: 1.7 to 2.0 s. A TOI check takes 25 to 190 ms.

## Measured in the run

| | |
|---|---|
| First build of the graph in WASM (headless, in memory) | 9.7 s |
| Verdict for a known signal, in the browser | 200 to 230 ms |
| The extra walk, sky and look-alike queries | 85 to 100 ms |
| Graph | 91,853 nodes, 149,800 relationships, sha256 `adc004b8f5e8b31d` |

## Bugs the suite found, all fixed on this branch

1. **On phones, the answer panel was cut off. This is also on `main`.** The answer column's grid track grew to the width of its widest content, 928 px inside a 333 px column, and the overflow was clipped, so the verdict, map and evidence were cut off at the right edge. The fix is `grid-template-columns: minmax(0, 1fr)` on `.view` and `.answer`.
2. **Graph walk labels overlapped.** On KOI-3132.01, the sky-route distance labels landed on the season lane labels. Distances now sit under each suspect node, and edge labels appear only in the sky view.
3. **The view bar covered the walk on phones.** It now sits above the canvas under 600 px.

Two first-run failures were mistakes in the tests, not in the site. The site correctly asks for coordinates for a star with no catalogued signal, and the evidence panel shows the bundled report rather than a CLI line.

## What changed in the product

- **Graph walk view** (`web/js/walk.js`, a `walk` handler in `web/worker.js`): the subgraph behind each answer, built from three extra read-only queries. One is a quantified-path walk along `NEXT`, one a `point.distance` sky search, and one a same-period search for look-alikes. It replaces the sky map as the first view of an answer, and the Kepler field view is still one click away.
- **Funnel under the map:** nodes in the graph → stars reached by a route → signals on them → same period and timing → plausible sources.
- **Shareable links for your own inputs:** `?kic=&period=&epoch=&depth=&ra=&dec=&kepmag=`, `?signal=` and `?source=`. The home page keeps its own URL.
- **Phone layout fix** (bug 1 above).
- **CI:** a second job runs the Playwright suite on Ubuntu.

## Not covered

- Firefox and Safari. Only Chromium was driven. Relate WASM relies on OPFS and `DecompressionStream`, which current Firefox and Safari support, but no one has run them.
- Real phones and touch. The 375 px check is an emulated viewport with a mouse.
- Screen readers. The checks confirm names and text summaries exist, not how a reader announces them.
- On screens under 600 px, the graph walk's labels are too small to read. The answer below it reads normally.
- In Playwright's throwaway browser contexts, OPFS is unavailable, so the site falls back to memory and says so. Real browsers and persistent profiles use OPFS, as tested above.

## Branches

`evidence-report` and `submission` are already contained in `main`. `dev-history` is the pre-squash history of the first seven commits, and its content is the root of `main`. Merging it would only duplicate those commits, so it is left as is.
