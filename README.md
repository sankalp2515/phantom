# Phantom

[![ci](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml/badge.svg)](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml) ![Relate 1.6.0](https://img.shields.io/badge/Relate-1.6.0-0a7) ![no API key](https://img.shields.io/badge/API%20key-not%20needed-555)

**Is that dip really from your star?** Before you announce a Kepler planet candidate, Phantom checks whether the dip is light from a different star reaching yours through the sky, the telescope's optics, or the detector itself, and shows you the route.

Phantom is built on **Relate by Neo4j 1.6.0**. One committed `.rl` file holds a graph of the Kepler detector and the sky. The same Cypher runs in the CLI (embedded Python), in a read-only MCP server for AI agents, and in your browser (Relate WASM).

**Try it:** run the [local browser demo](#browser-demo) without installing packages, or run `phantom vet --signal KOI-3132.01` after the CLI setup below.

---

## The problem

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

## What Phantom does

```
phantom vet --kic 9541295 --period 0.53665 --epoch 131.711 --depth 42

VERDICT: CONTAMINATION SUSPECTED
  Matches KEB-009541127-pri on KIC 9541127 (1:1 period, 0.261 / 0.28 sigma) through Direct-PRF, 132" away.
  Suspected source: KIC 9541127 (an eclipsing binary, Kp 12.56)
```

That is **KOI-3132.01, which the NASA Exoplanet Archive still lists as a planet candidate.** Its period and transit time match a 37%-deep eclipsing binary 132″ away, and Kepler's 2018 catalogue already named that binary as the source of two neighbouring false positives.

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

Verdicts are always one of: *known signal*, *contamination suspected*, *conflicting evidence*, *insufficient evidence*, *no known conflict detected*. Phantom never says "planet". Without detector coverage it abstains instead of clearing a candidate.

## How it uses Relate

**Storage mode: a single `.rl` file** (`phantom.rl`, 54 MB, committed). It is opened read-only by the CLI, the MCP server and `relate serve`. The browser loads the same graph from a 2 MB snapshot into Relate WASM and keeps it in **OPFS**, so the second visit opens instantly.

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

## The graph

```
(:Module)-[:HAS_OUTPUT]->(:Output)                      Kepler's 21 modules, 84 readout outputs
(:Column {module, col})-[:NEXT]->(:Column)              23,155 detector columns, chained per module
(:Star {kic, ra, dec, kepmag, loc: point})-[:IMAGED_ON {season, module, channel, output, row, col}]->(:Column)
(:Star)-[:HAS_SIGNAL]->(:Signal {id, src, period, epoch, depth, duration})
```

19,803 stars, 48,790 signals (DR25 threshold-crossing events, KOIs, Kepler and ground-based eclipsing binaries), 77,792 seasonal detector positions. **The answer key is never in the graph.** It lives in `data/eval/` and only the evaluator reads it.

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

## Setup

Requires Python 3.10+. Clone with `git clone https://github.com/sankalp2515/phantom && cd phantom`. Install dependencies once. The CLI, browser graph, and MCP server use bundled data and require no API key. Run these commands from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate                     # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -e ".[mcp,test]"          # pins relate-db==1.6.0

phantom vet --signal KOI-3132.01                  # a current planet candidate
phantom vet --signal 002711606-01                 # a source 1,990" away, along a CCD column
phantom family --kic 7198959                      # RR Lyrae and its echoes
phantom report --signal 002711606-01              # the same answer as a reproducible evidence report
phantom vet --kic 5689121 --period 13.769448 --epoch-bjd 2455630.245431 --depth 2348 --ra 285.907827 --dec 40.941988 --kepmag 16.332
python -m pytest -q
```

Run `npm --prefix web ci` before pytest to include the Node-based browser/CLI parity test. Node.js is optional for the browser demo itself.

### Browser demo

Run `python -m http.server -d web 8000`, then open [the detector case](http://localhost:8000/?ex=column). The first visit builds the bundled graph in Relate WASM, then OPFS keeps it. Chrome built the graph in about 16 seconds on the machine used for the clean-checkout review.

**MCP for agents** (Claude Desktop, Claude Code, any MCP client):

```json
{ "mcpServers": {
    "phantom": { "command": "phantom-mcp" },
    "phantom-cypher": { "command": "relate", "args": ["serve", "--mcp", "stdio", "--database", "phantom.rl", "--read-only"] }
} }
```

Phantom's tools are `vet_candidate`, `vet_known_signal`, `explain_route`, `find_family` and `evidence_report`, all read-only. `phantom-cypher` is Relate's own server for free-form read-only Cypher over the same file.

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

## Limits

- **Kepler only.** TESS has a different detector, so it needs its own hardware graph. The schema carries over; the data does not yet.
- **It names catalogued sources.** A contaminating star with no catalogued signal cannot be named; pixel-level centroid analysis is still needed.
- **Tolerances are DR25's** (5σ period and epoch, ±5 columns, a brightness-scaled light-spread radius). Phantom does not refit light curves.
- **Estimated positions** for uncatalogued stars can land on the wrong readout output near CCD edges (1.6% of placements in tests).
- **Relate limits we hit:** the browser cannot open a `.rl` file directly, so it loads a snapshot. The first build in WASM takes 15 to 25 s. Pinned to `relate-db==1.6.0` and `@relate/relate-wasm@1.6.0`.

## Credits and disclosure

- Method: Coughlin et al. 2014, AJ 147, 119; Thompson et al. 2018, ApJS 235, 38 (EphemMatch, MIT). Phantom re-implements their matching rules as Cypher over a detector graph and adds the graph, the routes, families, uncatalogued-star placement, the browser and the agent tools.
- Data: NASA Exoplanet Archive; Kepler DR25 via EphemMatch.
- **AI assistance:** this project was built with Claude Code (Anthropic), which wrote most of the code and documentation under the author's direction, and was reviewed with OpenAI Codex. The research and idea selection used ChatGPT and Claude. All results in this README come from the committed scripts.
- Licence: MIT. The redistributed EphemMatch data keeps its MIT licence (`data/ephemmatch/LICENSE-EphemMatch-MIT`).
