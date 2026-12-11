# Phantom

[![ci](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml/badge.svg)](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml) ![Relate 1.6.0](https://img.shields.io/badge/Relate-1.6.0-0a7) ![no API key](https://img.shields.io/badge/API%20key-not%20needed-555)

**Is that dip really from your star?** Phantom checks a Kepler or TESS planet candidate for light from another star. It names the star whose light most likely made the dip and shows the physical route it took: across the sky, through the telescope's optics, or along a CCD column. The routes are walks over a Relate graph of the Kepler detector.

**New, on live TESS candidates:** checking all 5,219 open TESS Objects of Interest, Phantom flags **six contamination leads: open candidates with a known Gaia DR3 eclipsing binary within one 21″ TESS pixel-width of the target** that matches the period, the transit times and the depth, and a seventh whose own star is a Gaia eclipsing binary at twice its period. Four of the six have no follow-up light curves recorded on ExoFOP. As a control, moving each transit time by half a period gives zero such matches; the control checks for chance matches, it does not measure accuracy on new candidates. Which star actually dims still needs an observation. We then checked TESS's own light curves against predictions fixed by Gaia: **TOI-3063.01's dips alternate in depth (7.3 vs 5.4 ppt, 5σ from equal), as the binary's two eclipses do and a planet's cannot**; two more show a weak secondary eclipse where Gaia puts it, and one does not ([details](docs/tess.md#checked-against-tesss-own-light-curves)). Observers get a [watchlist with the next transit times](docs/tess-watchlist.csv). Details: [docs/tess.md](docs/tess.md). Try them in the browser, in the TESS tab: [TOI-3063.01](https://sankalp2515.github.io/phantom/app.html?ex=toi3063).

## Try it

**In your browser, no install, no account, no API key:** [https://sankalp2515.github.io/phantom/](https://sankalp2515.github.io/phantom/)
The page downloads a snapshot and builds the graph in Relate WASM, once per browser (Kepler: 2 MB, about 11 s; TESS: 1.4 MB, about 3 s; measured cold in a fresh browser). Later visits open it from the browser's storage.

| Open this | Expected result |
|---|---|
| [002711606-01, a dip from 1,990″ away](https://sankalp2515.github.io/phantom/app.html?ex=column) | **Contamination suspected.** Source KIC 3339563, 1,990″ away, on the same CCD column in 4 of 4 seasons. The graph walk shows the four `IMAGED_ON` lanes and the `NEXT` chain; under it, the retrospective benchmark (22.27 → 3.29 candidate stars per signal). |
| [TOI-3063.01, an open TESS planet candidate](https://sankalp2515.github.io/phantom/app.html?ex=toi3063) | **Contamination suspected** (a lead). Gaia DR3 5258610764422238208, 4.5″ away (closer than one 21″ TESS pixel), runs on twice the TOI period with eclipses 0.12 h from the transit times; it needs a 24% eclipse and Gaia measures 26%. Links to the ExoFOP and Gaia records, the next transit times, and the TESS light-curve check. |
| [KOI-3132.01, still listed by NASA as a planet candidate](https://sankalp2515.github.io/phantom/app.html?ex=koi3132) | **Contamination suspected** from the eclipsing binary KIC 9541127, 132″ away, with the evidence report and its archival light-curve comparison. |

One command reproduces the first case from a clone: `phantom vet --signal 002711606-01` (setup below).

### For judges: where each criterion is answered

Also on the site: [For judges](https://sankalp2515.github.io/phantom/judges.html).

| Criterion | Where |
|---|---|
| Relate and connected context (30) | [How it uses Relate](#how-it-uses-relate): the detector as a graph, one Cypher statement with a quantified path over `NEXT`, the point index and `point.withinBBox`; two single-file stores opened read-only by the CLI, the MCP server and `relate serve --mcp`; Relate WASM + OPFS in the browser. **Agent test ([pre-registered](eval/agent_ab/PREREG.md)):** a Claude agent with only Phantom's MCP tools named the published source in **18 of 20** held-out signals (8 of 8 along a CCD column), against **8 of 20** with web search, in a median 8.9 s against 46.2 s ([results](eval/agent_ab/RESULTS.md)). |
| Functionality (25) | The three live cases above; `phantom verify` (22 checks, a few seconds); 51 Python tests, browser/CLI parity, 38 Playwright checks ([evaluation](docs/evaluation.md)). |
| Usefulness (20) | [Six TESS contamination leads](docs/tess.md) with a [watchlist of transit times](docs/tess-watchlist.csv); TESS's light curve shows TOI-3063.01's alternating eclipses (5σ); [KOI-3132.01](docs/koi3132.md). |
| Documentation (15) | This README follows the hackathon template; every command shows its expected output. |
| Creativity (10) | The telescope's hardware as graph nodes: light 1,990″ along a CCD column, invisible to any sky search. |

**Check every claim in one command:** `phantom verify` re-runs the headline answers, the epoch regression, the six TESS leads with their half-period controls and the store checksums (22 checks).

Each answer opens on the **graph walk**: the subgraph Relate traversed for that answer, drawn from the query rows as they come back. It shows one lane per observing season (`IMAGED_ON` to the star's column), the `NEXT` chain five columns each way, the stars on it, the sky neighbours within light-spread reach, the stars whose `:Signal` matches, and the look-alikes ruled out, each with its reason. Hover any node to see its properties. **Around the star** moves the same nodes to their true sky positions, and **Kepler field** shows all 19,803 stars. Your own inputs get a shareable link (`app.html?kic=…&period=…&epoch=…`, or `?signal=…`).

**On the command line** (Python 3.10+; the graph is in the repo):

```bash
git clone https://github.com/sankalp2515/phantom && cd phantom
python -m pip install -e .
phantom vet --signal KOI-3132.01
```

Expected output (first lines):

```
VERDICT: CONTAMINATION SUSPECTED
  Matches KEB-009541127-pri on KIC 9541127 (1:1 period, 0.333 / 0.125 sigma) through Direct-PRF, 132" away. (KIC 9541295 already lists 009541295-01 at this period.)

  Suspected source: KIC 9541127 (KEB-009541127-pri, Kp 12.56), 132" away
  Route: Direct-PRF: its light spreads across the sky onto your star
```

**TESS candidates** (a second single-file store, `tess.rl`, in the repo):

```bash
phantom tess --toi 3063.01
```

```
TOI-3063.01 (TFOPWG: PC)
VERDICT: CONTAMINATION SUSPECTED
  Gaia DR3 5258610764422238208, a Gaia DR3 eclipsing binary 4" away (closer than one 21" TESS pixel), runs on half
  its period (0.03 sigma) and eclipses at this transit time (0.12 h off, 0.25 sigma over 1370 cycles). It would need
  a 24% eclipse on its own; its measured eclipse is 26%.
```

## Use case

A transit is a small dip in a star's brightness. Kepler measured about 200,000 stars through one shared set of 42 CCDs, and light does not stay where it belongs:

- A bright star's light spreads across the sky onto its neighbours.
- Charge bleeds along a CCD column, so two stars on the same column can share a dip even when they are 30 arcminutes apart.
- Readout electronics for one output leak into the next ("cross-talk").
- The optics reflect light to the mirrored position across the field (a ghost).

The faint star then shows a planet-like dip that is not its own. Of Kepler's 9,564 planet candidates (KOIs), NASA has ruled **4,839 false positives; 2,162 of those because the light came from somewhere else** (NASA Exoplanet Archive, cumulative KOI table). Those checks took the Kepler team years, and they only cover the signals Kepler's own pipeline found.

The problem is back. In November 2026, [two amateurs working with OpenAI's Codex and Astra](https://openai.com/index/searching-for-distant-planets-with-astra/) searched the Kepler and TESS archives. One search flagged more than 200 Kepler signals, 10 of them known planets, and the strongest new candidates went to professional astronomers for review. Since August 2026, [ExoFOP accepts community candidates](https://exofop.ipac.caltech.edu/tess/candidate_help.php) only after peer-reviewed publication, so a candidate needs a documented vetting trail before anyone else will look at it. Follow-up telescope time is scarce, and a candidate that is really an echo of an eclipsing binary across the detector wastes it. The usual quick check, "is there a bright star within a minute of arc?", **cannot see a detector or optics route at all**. In Kepler's own traced cases, 272 of 1,859 (about 15%) came through the detector or the optics, and every sky-cone search in our evaluation scores 0 on them.

**Who it is for**
- Amateur astronomers and the AI discovery agents they run on the Kepler archive, before they report a candidate.
- Follow-up observers deciding which candidates deserve a night of telescope time.
- Planet Hunters volunteers who want to know why a promising dip was ruled out.


**The relationships that matter** are physical ones: which stars land on the same CCD column in each of Kepler's four roll positions, which readout outputs share electronics, which positions mirror through the optics, and which stars' light reaches each other on the sky. Then, for each star reached, whether its catalogued signal has the same period and transit time.

### What Phantom finds

The command in [Try it](#try-it) checks **KOI-3132.01, which the NASA Exoplanet Archive still lists as a planet candidate.** Its period and transit time match a 37%-deep eclipsing binary 132″ away, and Kepler's 2018 catalogue already named that binary as the source of two neighbouring false positives.

We then checked the Kepler data itself ([full write-up](docs/koi3132.md)):
- KOI-3132.01's folded light curve is a scaled copy of the binary's around the whole orbit, including the brightness changes between eclipses that a planet cannot produce. A planet model fits with χ² 106.9; the scaled binary fits with χ² 25.6. Three unrelated control stars show nothing.
- NASA's own records about it disagree: the Certified False Positive table says "possible planet, target is source"; the positional-probability table gives the target 0.02% and an "unknown background source" 99.98%; the pipeline measured the in-transit light 4.6″ (about 14σ) off the target. None of them names a source. Phantom does.

![KOI-3132.01 follows the binary](docs/koi3132.png)

This is our analysis of public data, not a NASA disposition, so Phantom's verdict stays "contamination suspected".

Three ways to ask:

| You have | Command | You get |
|---|---|---|
| A new candidate | `phantom vet --kic K --period P --epoch E --depth D` | A verdict, a one-sentence reason, ranked suspected sources and the physical route |
| A catalogued signal | `phantom vet --signal KOI-3132.01` | The same, excluding the signal itself |
| A bright star | `phantom family --kic 7198959` | Every signal elsewhere that star may be producing. RR Lyrae explains 336 signals on 274 stars, up to 2.5° away |
| A candidate someone else will review | `phantom report --signal KOI-3132.01 --out report.md` | A shareable [evidence report](docs/evidence-report.md): the verdict and route, detector coverage for each season, same-period signals that were checked and ruled out, uncertainty, the next check before follow-up, and provenance (graph checksum, catalogue and code versions) |

Verdicts are always one of: *known signal*, *contamination suspected*, *conflicting evidence*, *insufficient evidence*, *no known conflict detected*. Phantom never says "planet". Without detector coverage it abstains instead of clearing a candidate. *Known signal* needs the period **and** the transit time to match a signal already catalogued on the same star; a period-only match is reported as a lead that asks for the epoch.

## How it uses Relate

- **Mode: single file.** `phantom.rl` (54 MB) is committed to the repository.
- **Why this mode:** the whole vetting graph ships with the code, so a judge, a CI run or an agent opens the exact graph we evaluated, with no build step and no server. The CLI, the MCP server and `relate serve` open it **read-only**, so nothing a user or agent does can change it. The file is portable across machines and checksummed in every evidence report (`sha256 adc004b8f5e8b31d`).
- **In the browser:** Relate WASM cannot open a `.rl` file directly, so the page builds the same graph from `web/data/graph.json.gz` (exported from `phantom.rl` by `python -m phantom.export`) inside one transaction, then keeps it in the browser's OPFS storage. A parity test checks that the browser and the CLI give the same verdicts.
- **What the graph models:**

```
(:Module)-[:HAS_OUTPUT]->(:Output)                      Kepler's 21 modules, 84 readout outputs
(:Column {module, col})-[:NEXT]->(:Column)              23,155 detector columns, chained per module
(:Star {kic, ra, dec, kepmag, loc: point})-[:IMAGED_ON {season, module, channel, output, row, col}]->(:Column)
(:Star)-[:HAS_SIGNAL]->(:Signal {id, src, period, epoch, depth, duration})
```

19,803 stars, 48,790 signals (DR25 threshold-crossing events, KOIs, Kepler and ground-based eclipsing binaries), 77,792 seasonal detector positions. **The answer key is never in the graph.** It lives in `data/eval/` and only the evaluator reads it.

- **The TESS store** (`tess.rl`, 17 MB, single file, opened read-only the same way):

```
(:Star {id, tic, gaia, ra, dec, mag, loc: point})-[:HAS_SIGNAL]->(:Signal {id, src, period, eperiod, epoch, eepoch, depth, duration, disposition})
```

12,288 stars and 16,832 signals: every TOI on ExoFOP (`src: 'TOI'`) and the primary and secondary eclipses of the 4,534 Gaia DR3 eclipsing binaries within 3′ of a TOI (`src: 'GaiaEB'`). One Cypher statement uses the point index to reach every star within 3′ and keeps the signals whose period (up to a 1:5 ratio) and transit times match; Python then asks whether that star is bright enough to make the dip.

**Why a graph:** the Kepler detector *is* a graph. The question "which stars can put light on mine?" is a walk:

```cypher
// every star on the same CCD module, same observing season, within 5 columns of mine
MATCH (t:Star {kic: $kic})-[a:IMAGED_ON]->(:Column)-[:NEXT]-{0,5}(:Column)<-[b:IMAGED_ON]-(p:Star)
WHERE a.season = b.season AND p <> t
MATCH (p)-[:HAS_SIGNAL]->(s:Signal) ...
```

Stars move to a different module every season as the spacecraft rolls. A source that shares your star's column in all four seasons is a strong suspect. Finding it takes a quantified path over hardware nodes, not a radius search. The same query unions two more routes: sky neighbours from the **point index** (`point.distance` on `Star.loc`) and the mirrored position through the field centre (`point.withinBBox`). The period and transit-time test runs in the same Cypher statement, with the published DR25 tolerances.


| Relate feature | Where Phantom uses it, and why |
|---|---|
| Single-file `.rl` store | The whole vetting graph ships with the repo. Judges and agents open it read-only. |
| Quantified path patterns `-[:NEXT]-{0,5}-` | Walk the detector's column chain to find stars that share a column, the route a cone search cannot see. |
| Point index, `point.distance`, `point.withinBBox` | Sky routes and reflection ghosts, and placing an uncatalogued star on the detector from its neighbours. |
| `CALL { … UNION ALL … }` | One statement returns every route at once, so the answer and its evidence come from one query. |
| Embedded Python (`relate-db`) | The CLI, the evaluation harness and Phantom's MCP server. |
| Relate WASM + OPFS + transactions | The browser builds the graph once inside a transaction (all or nothing), then opens it from OPFS. |
| `relate serve --mcp --read-only` | Raw read-only Cypher for agents, next to Phantom's typed tools. There is no write tool. |
| `PROFILE` | One click in the browser shows the plan for the answer you are looking at. |


## Setup and run

The browser demo needs nothing installed: [https://sankalp2515.github.io/phantom/](https://sankalp2515.github.io/phantom/). For everything else, run these from the repository root (Python 3.10+, no API key):

```bash
python -m venv .venv
source .venv/bin/activate                     # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -e ".[mcp,test]"          # pins relate-db==1.6.0

phantom vet --signal KOI-3132.01                  # a current planet candidate
phantom vet --signal 002711606-01                 # a source 1,990" away, along a CCD column
phantom family --kic 7198959                      # RR Lyrae and its echoes
phantom report --signal 002711606-01              # the same answer as a shareable evidence report
phantom vet --kic 11904151 --period 0.83749133 --epoch 131.574756 --depth 192   # Kepler-10 b: known signal
phantom verify                                    # 22 checks of the README's claims, a few seconds
python -m pytest -q
```

Run `npm --prefix web ci` before pytest to include the Node-based browser/CLI parity tests. To serve the site locally: `python web/tools/serve.py 8000`, then open `http://localhost:8000/app.html?ex=column`.

**End-to-end browser tests** (Playwright, Chromium, the real Relate WASM engine): `pip install playwright && python -m playwright install chromium`, then run `PHANTOM_E2E=1 python -m pytest tests/e2e` (about 5 minutes). Screenshots land in `eval/e2e/`. What it covers: [docs/evaluation.md](docs/evaluation.md).

**MCP for agents** (Claude Desktop, Claude Code, any MCP client):

```json
{ "mcpServers": {
    "phantom": { "command": "phantom-mcp" },
    "phantom-cypher": { "command": "relate", "args": ["serve", "--mcp", "stdio", "--database", "phantom.rl", "--read-only"] }
} }
```

Phantom's tools are `vet_candidate`, `vet_known_signal`, `explain_route`, `find_family`, `evidence_report` and `vet_toi` (TESS), all read-only. `phantom-cypher` is Relate's own server for free-form read-only Cypher over the same file.

See the [verified live agent demo](docs/agent-demo.md) for an absolute-path MCP setup and a prompt that lets the agent discover the likely source.

**Rebuild the graph from the raw inputs:** `phantom build` (15 s), then `python -m phantom.export` to regenerate the browser snapshot and `web/queries.js` from `phantom/queries.py`.


## Where the data lives

| Path | What | Source and licence |
|---|---|---|
| `phantom.rl` | The Relate store (single file) | Built by `phantom build` |
| `data/ephemmatch/` | DR25 TCEs, KOIs, eclipsing binaries, per-season CCD positions | [Pinned EphemMatch source](https://github.com/JeffLCoughlin/EphemMatch/tree/9178ff30c5916d3459c63a222abf6f6f42cd713b), MIT (licence included) |
| `data/eval/` | DR25 contamination results (answer key, never loaded into the graph) | EphemMatch, MIT |
| `data/nasa/` | Kepler KOI dispositions; positions of the 200,038 Kepler DR25 targets | [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu), public |
| `web/data/graph.json.gz` | Browser snapshot of `phantom.rl` | `python -m phantom.export` |


## Does it work?

Labels: Kepler DR25 traced 1,859 contaminated signals to the star they came from ([Thompson et al. 2018](https://archive.stsci.edu/files/live/sites/mast/files/home/missions-and-data/kepler/_documents/Thompson_2018_ApJS_235_38%281%29.pdf), Appendix A.6). Phantom has to find each source by walking the graph.

Right source named first (Hit@1). The same period and transit-time test and the same ranking in every arm; only the set of stars considered differs.

| Arm | All 1,859 rows | 1,567 rows with an identified parent (DR25 flag 0) | 272 detector and optics rows | Stars to inspect per signal |
|---|---|---|---|---|
| **G** Phantom graph | 1,829 / 1,859 (98.4%) | 1,566 / 1,567 (99.9%) | 257 / 272 | 3.15 |
| **G′** Phantom, each star treated as uncatalogued | 1,824 / 1,859 (98.1%) | 1,564 / 1,567 (99.8%) | 252 / 272 | 3.15 |
| **T** Period and transit time only, no geometry | 1,647 / 1,859 (88.6%) | 1,514 / 1,567 (96.6%) | 186 / 272 | 20.78 |
| **B** Sky cone, brightness-scaled radius | 1,574 / 1,859 (84.7%) | 1,445 / 1,567 (92.2%) | 0 / 272 | 2.17 |
| **A** Sky cone, 60″ (the usual quick check) | 802 / 1,859 (43.1%) | 738 / 1,567 (47.1%) | 0 / 272 | 0.89 |

Stars to inspect is the mean number of distinct candidate source stars an arm returns per signal; on the 1,567 identified-parent rows it is 3.29 for Phantom and 22.27 for timing only (about 85% fewer). Median answer time for G: 25 ms (embedded Python, Windows laptop). Source labels are never loaded into the graph.

**Read this honestly.** Those labels were made with the ephemeris-matching method that Phantom re-implements ([Coughlin et al. 2014](https://ui.adsabs.harvard.edu/abs/2014AJ....147..119C)). So agreement shows a faithful implementation, not accuracy on new candidates. Matching the period alone ("T") is a strong baseline for picking the source. What it cannot do is tell you *how* the light got there, and it leaves you more stars to check. Every sky-cone search scores 0 on the cases carried by the detector or the optics.

**Independent check** (NASA's own dispositions, which Phantom never sees):

| NASA group (Kepler KOIs in the graph) | Phantom flags a plausible source on another star |
|---|---|
| Confirmed planets | **0 of 2,741** |
| Current planet candidates | 1 of 1,764 (KOI-3132.01, above) |
| False positives where pixel data showed the light moving off the target (centroid offset) | 759 of 1,693 (45%) |
| ... of which DR25's own ephemeris match did *not* flag | 16 of 905 |
| False positives flagged by DR25 ephemeris matching (agreement, not independent) | 953 of 1,025 (93%) |

Phantom can only name a source that has a catalogued signal. A false positive caused by a quiet neighbour, which only pixel data can reveal, is outside its reach, so read the centroid row as a lower bound.

**Uncatalogued stars:** for a star that is not in the graph (the Astra candidates were never Kepler targets), Phantom estimates its detector position per season by fitting the positions of its catalogued neighbours. In leave-one-out tests, 98% of seasonal positions land within 2 pixels of the true one (median error 0 pixels; 1.6% land on the wrong readout output near CCD edges). Treating every labelled star as uncatalogued, with its own entry hidden, costs 5 of 1,859 cases (the "G′" row).

Reproduce everything: `python -m phantom eval` (about 10 minutes) and `python -m phantom independent`.

**The browser gives the CLI's answers.** 38 Playwright checks drive the live site on Relate WASM. Every worked example's verdict equals the report `phantom report` wrote for the same inputs. The graph walk's look-alike list equals the report's "ruled out" list, and the family view finds the CLI's 336 RR Lyrae echoes. The checks also cover typed inputs and shared links, input errors, OPFS reuse on a second visit, light and dark themes, reduced motion, and widths from 375 to 1440 px. The TESS tab runs a port of `phantom/tess.py` on its own Relate store; on 726 TOIs (every one with a non-default verdict, plus a random 400) it gives the CLI's verdict, explanation and match list word for word (`tests/test_tess_parity.py`). Details are in [docs/evaluation.md](docs/evaluation.md).


## Limits

- **TESS is checked at the catalogue level.** A TOI is matched against the TOIs and Gaia DR3 eclipsing binaries within 3′; TESS has no detector graph like Kepler's (cameras, CCDs, sectors) yet, so column and readout routes are not tested there.
- **It names catalogued sources.** A contaminating star with no catalogued signal cannot be named; pixel-level centroid analysis is still needed.
- **Tolerances are DR25's** (5σ period and epoch, ±5 columns, a brightness-scaled light-spread radius). Phantom does not refit light curves.
- **Estimated positions** for uncatalogued stars can land on the wrong readout output near CCD edges (1.6% of placements in tests).
- **Small screens:** under 600 px the graph walk fits on screen but its labels are too small to read. The verdict, coverage, ruled-out list and evidence below it read normally.
- **Relate limits we hit:** the browser cannot open a `.rl` file directly, so it loads a snapshot. The first build in WASM takes 15 to 25 s. Pinned to `relate-db==1.6.0` and `@relate/relate-wasm@1.6.0`.


## Relate capabilities, data, tools and AI

- **Relate capabilities used:** single-file `.rl` store opened read-only; embedded Python (`relate-db` 1.6.0); Relate WASM (`@relate/relate-wasm` 1.6.0) with OPFS persistence and transactions; quantified path patterns; the point index with `point.distance` and `point.withinBBox`; `CALL { … UNION ALL … }` subqueries; `PROFILE`; `relate serve --mcp --read-only`.
- **Data sources:** Kepler DR25 TCEs, KOIs and eclipsing binaries with per-season CCD positions via [EphemMatch](https://github.com/JeffLCoughlin/EphemMatch/tree/9178ff30c5916d3459c63a222abf6f6f42cd713b) (MIT); NASA Exoplanet Archive KOI dispositions and Kepler target positions; Kepler light curves from MAST for the KOI-3132.01 analysis, and TESS QLP and TESS-SPOC light curves for the TESS check (both via lightkurve); ExoFOP-TESS TOI table and Gaia DR3 eclipsing binaries for `tess.rl`. Checksums: [`data/PROVENANCE.md`](data/PROVENANCE.md).
- **Third-party tools:** Python, `relate-db`, `@relate/relate-wasm`, the `mcp` Python SDK, pytest, Node.js (parity tests only), lightkurve and matplotlib (optional analysis extra), Google Fonts (Archivo, Instrument Sans, JetBrains Mono), GitHub Pages and GitHub Actions.
- **Optional runtime AI via MCP:** Phantom itself calls no model and needs no key. Any MCP client (Claude Desktop, Claude Code, Codex) can use its read-only tools with the client's own model; see the [recorded agent run](docs/agent-demo.md).
- **AI-assisted development:** built with Claude Code (Anthropic), which wrote most of the code and documentation under the author's direction, and reviewed with OpenAI Codex. Research and idea selection used ChatGPT and Claude. Every number in this README comes from the committed scripts.
- **Method and licence:** Coughlin et al. 2014, AJ 147, 119; Thompson et al. 2018, ApJS 235, 38. Phantom re-implements their matching rules as Cypher over a detector graph and adds the graph, the routes, families, uncatalogued-star placement, the evidence report, the browser app and the agent tools. MIT licence; the redistributed EphemMatch data keeps its MIT licence (`data/ephemmatch/LICENSE-EphemMatch-MIT`).
