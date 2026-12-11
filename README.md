<div align="center">

<img src="docs/assets/readme/banner.webp" alt="Phantom: Is that dip really from your star? A sky map with KOI-3132.01 and the eclipsing binary KIC 9541127 that most likely made its dip." width="100%">

<br>

**Phantom names the star whose light made a planet-like dip, and the route the light took: across the sky, through the telescope's optics, or along a CCD column.**<br>
It walks a [Relate](https://relatedb.ai) graph of the Kepler detector, and checks live TESS candidates against Gaia DR3 eclipsing binaries.

[![CI](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml/badge.svg)](https://github.com/sankalp2515/phantom/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1E7A4C)](LICENSE)
[![Live demo](https://img.shields.io/badge/live-sankalp2515.github.io%2Fphantom-C8F031)](https://sankalp2515.github.io/phantom/)
[![Relate 1.6.0](https://img.shields.io/badge/Relate-1.6.0_·_CLI_·_MCP_·_WASM-0A7A6A)](#how-it-uses-relate)
[![Agent test](https://img.shields.io/badge/agent_test-18%2F20_vs_8%2F20_web-151412)](eval/agent_ab/RESULTS.md)
[![phantom verify](https://img.shields.io/badge/phantom_verify-22_checks-151412)](#verify-every-claim)
[![No API key](https://img.shields.io/badge/API_key-not_needed-555)](#setup-and-run)

[**Try it live**](https://sankalp2515.github.io/phantom/) · [Open the app](https://sankalp2515.github.io/phantom/app.html) · [What it finds](#what-phantom-finds) · [How it uses Relate](#how-it-uses-relate) · [Results](#does-it-work) · [Setup and run](#setup-and-run) · [Verify every claim](#verify-every-claim)

</div>

---

## Use case

A planet crossing its star dims it by a fraction of a percent. Telescopes watch thousands of stars through one shared detector, and light does not stay where it belongs. A faint star can show a planet-like dip that is really another star's eclipse.

| How the light gets there | Why the usual check misses it |
|---|---|
| **Sky:** a bright neighbour's light spreads past its own pixels | The quick check ("a bright star within an arcminute?") catches some of these |
| **Detector column:** charge bleeds along a CCD column, up to 30′ away | Invisible to any sky search: the stars are far apart on the sky |
| **Cross-talk:** one readout's electronics leak into the next | Invisible to any sky search |
| **Optics:** a ghost reflects to the mirrored side of the field | Invisible to any sky search |

NASA ruled 2,162 of Kepler's 9,564 candidates false positives because the light came from another star. In Kepler's own traced cases, **272 of 1,859 (about 15%) came through the detector or the optics, and every sky-cone search scores 0 on them.** The question is current again. AI agents now search the Kepler and TESS archives for new candidates ([OpenAI, Nov 2026](https://openai.com/index/searching-for-distant-planets-with-astra/)), and follow-up telescope time is scarce.

**Who it is for:** follow-up observers choosing which candidate gets a night of telescope time, amateur astronomers and the AI agents they run before reporting a candidate, and Planet Hunters volunteers asking why a dip was ruled out.

**The relationships that matter** are physical: which stars land on the same CCD column in each of Kepler's four roll positions, which readout outputs share electronics, which positions mirror through the optics, and whose light reaches whom on the sky. Then, for each star reached, whether its catalogued signal runs on the same clock.

## What Phantom finds

<table>
<tr>
<td width="50%" valign="top">

**A dip from 1,990″ away** · [open it live](https://sankalp2515.github.io/phantom/app.html?ex=column)<br>
Signal 002711606-01 matches the eclipsing binary KIC 3339563, half a degree away. The two stars land on the same CCD column in **4 of 4 seasons**, so charge bleeds from one to the other. The graph walk draws the `IMAGED_ON` lanes and the `NEXT` chain Relate walked.

</td>
<td width="50%" valign="top">

**Six live TESS leads** · [open TOI-3063.01](https://sankalp2515.github.io/phantom/app.html?ex=toi3063)<br>
Of 5,219 open TESS candidates, six have a Gaia DR3 eclipsing binary closer than one 21″ TESS pixel, on the same clock and deep enough to make the dip. With every transit time shifted half a period, there are none. In TESS's own data, **TOI-3063.01's dips alternate 7.3 / 5.4 ppt (5σ)**, as the binary's eclipses do.

</td>
</tr>
<tr>
<td><img src="docs/assets/readme/app-column.webp" alt="Phantom app: contamination suspected for 002711606-01, the graph walk showing four observing seasons on detector columns leading to KIC 3339563"></td>
<td><img src="docs/assets/readme/app-tess.webp" alt="Phantom app, TESS tab: contamination suspected for TOI-3063.01, a Gaia DR3 eclipsing binary 4.5 arcseconds away inside one 21 arcsecond TESS pixel"></td>
</tr>
</table>

**KOI-3132.01, still listed by NASA as a planet candidate,** matches an eclipsing binary 132″ away ([open it live](https://sankalp2515.github.io/phantom/app.html?ex=koi3132)). Its archival Kepler light curve is a scaled copy of the binary's around the whole orbit: χ² 25.6 against 106.9 for a planet ([the case](docs/koi3132.md)). This is our analysis of public data, not a NASA disposition.

<details>
<summary><b>Everything else Phantom does</b></summary>

<br>

| You have | Command | You get |
|---|---|---|
| A new Kepler candidate | `phantom vet --kic K --period P --epoch E --depth D` | A verdict, a one-sentence reason, ranked suspected sources and the physical route |
| A catalogued signal | `phantom vet --signal KOI-3132.01` | The same, excluding the signal itself |
| A TESS candidate | `phantom tess --toi 3063.01` | Gaia and TOI matches with timing, the depth the source would need, the next transit times |
| A bright star | `phantom family --kic 7198959` | Every signal elsewhere it may be producing: RR Lyrae explains 336 signals on 274 stars |
| A candidate for review | `phantom report --signal KOI-3132.01 --out report.md` | A shareable [evidence report](docs/evidence-report.md): route, per-season coverage, ruled-out look-alikes, uncertainty, the next check, provenance |
| An AI agent | `phantom-mcp` | Six read-only MCP tools on the same graph ([below](#mcp-for-agents)) |

Verdicts are *known signal*, *contamination suspected*, *conflicting evidence*, *insufficient evidence* or *no known conflict detected*. TESS adds *eclipsing binary at this position* and *same signal as another TOI*. Phantom never says "planet", and it abstains rather than clear a candidate it has no detector coverage for.

</details>

## How it uses Relate

- **Mode: single file.** Two committed stores: `phantom.rl` (Kepler, 54 MB) and `tess.rl` (TESS, 17 MB).
- **Why this mode:** the graph ships with the code. A judge, a CI run or an agent opens exactly the graph we evaluated, with no build step and no server. The CLI, the MCP server and `relate serve` open both stores **read-only**, so nothing a user or agent does can change them. Every evidence report carries the store's checksum (`sha256 adc004b8f5e8b31d`).
- **In the browser:** Relate WASM 1.6.0 cannot open a `.rl` file, so the page builds the same graph from a snapshot exported from each store (`web/data/graph.json.gz`, `web/data/tess.json.gz`). It builds inside one transaction and keeps the result in the browser's OPFS storage. Parity tests check that the browser and the CLI give the same answers.
- **What the graph models:** the Kepler detector *is* a graph.

```
(:Module)-[:HAS_OUTPUT]->(:Output)                      Kepler's 21 modules, 84 readout outputs
(:Column {module, col})-[:NEXT]->(:Column)              23,155 detector columns, chained per module
(:Star {kic, ra, dec, kepmag, loc: point})-[:IMAGED_ON {season, module, channel, output, row, col}]->(:Column)
(:Star)-[:HAS_SIGNAL]->(:Signal {id, src, period, epoch, depth, duration})
```

19,803 stars, 48,790 signals and 77,792 seasonal detector positions. **The answer key is never in the graph**: it lives in `data/eval/`, and only the evaluator reads it.

"Which stars can put light on mine?" is a walk:

```cypher
// every star on the same CCD module, same observing season, within 5 columns of mine
MATCH (t:Star {kic: $kic})-[a:IMAGED_ON]->(:Column)-[:NEXT]-{0,5}(:Column)<-[b:IMAGED_ON]-(p:Star)
WHERE a.season = b.season AND p <> t
MATCH (p)-[:HAS_SIGNAL]->(s:Signal) ...
```

Stars land on a different module each season as the spacecraft rolls. A source that shares your star's column in all four seasons is a strong suspect, and finding it takes a quantified path over hardware nodes, not a radius search. The same statement unions sky neighbours from the **point index** and the mirrored position through the field centre (`point.withinBBox`), then runs DR25's period and transit-time test.

<details>
<summary><b>The TESS store, and every Relate feature used</b></summary>

<br>

```
(:Star {id, tic, gaia, ra, dec, mag, loc: point})-[:HAS_SIGNAL]->(:Signal {id, src, period, eperiod, epoch, eepoch, depth, duration, disposition})
```

`tess.rl` holds 12,288 stars and 16,832 signals: every TOI on ExoFOP (`src: 'TOI'`), plus the primary and secondary eclipses of the 4,534 Gaia DR3 eclipsing binaries within 3′ of a TOI (`src: 'GaiaEB'`). One Cypher statement reaches every star within 3′ through the point index, and keeps the signals whose period (up to a 1:5 ratio) and transit times match. TESS has no detector graph yet, so it is checked at the catalogue level.

| Relate feature | Where Phantom uses it, and why |
|---|---|
| Single-file `.rl` stores | The vetting graphs ship with the repo; judges and agents open them read-only |
| Quantified path patterns `-[:NEXT]-{0,5}-` | Walk the column chain: the route a cone search cannot see |
| Point index, `point.distance`, `point.withinBBox` | Sky routes, reflection ghosts, TESS neighbours, placing uncatalogued stars |
| `CALL { … UNION ALL … }` | Every route in one statement, so the answer and its evidence come from one query |
| Embedded Python (`relate-db`) | The CLI, the evaluation harness and the MCP server |
| Relate WASM + OPFS + transactions | The browser builds each graph once, all or nothing, then reopens it from OPFS |
| `relate serve --mcp --read-only` | Optional raw read-only Cypher for agents, next to Phantom's typed tools |
| `PROFILE` | One click in the browser shows the plan for the answer on screen |

</details>

## Does it work?

| Test | Result |
|---|---|
| **Retrospective, 1,567 Kepler cases with a published source** ([Thompson et al. 2018](https://archive.stsci.edu/files/live/sites/mast/files/home/missions-and-data/kepler/_documents/Thompson_2018_ApJS_235_38%281%29.pdf)) | Published source named first in **1,566**; matching period and timing alone gets 1,514 and leaves 22.27 stars to inspect per signal, against **3.29** |
| **Detector and optics routes** (272 cases) | Phantom names **257**; every sky-cone search names **0** |
| **Agent test, pre-registered** ([PREREG](eval/agent_ab/PREREG.md), [results](eval/agent_ab/RESULTS.md)) | A Claude agent with only Phantom's MCP tools named the source in **18 of 20** held-out signals (8 of 8 along a CCD column); with web search instead, **8 of 20**, in a median 46 s against 9 s |
| **NASA dispositions Phantom never sees** | **0 of 2,741** confirmed planets flagged; 1 of 1,764 current candidates (KOI-3132.01) |
| **TESS, all 5,219 open candidates** ([details](docs/tess.md)) | 6 contamination leads; 0 with transit times shifted half a period; 12 of 15 TFOPWG-named sources re-found |

**Read this honestly.** The Kepler labels come from the ephemeris-matching method Phantom re-implements ([Coughlin et al. 2014](https://ui.adsabs.harvard.edu/abs/2014AJ....147..119C)), so agreement shows a faithful implementation, not accuracy on new candidates. In the agent test, one of the three registered predictions failed: the web agent found 3 of the 10 column and cross-talk sources. Both reported here as they came out.

<details>
<summary><b>Full Kepler table, independent checks and browser parity</b></summary>

<br>

Right source named first (Hit@1). Every arm uses the same timing test and ranking; only the set of stars considered differs.

| Arm | All 1,859 rows | 1,567 rows with an identified parent | 272 detector and optics rows | Stars to inspect per signal |
|---|---|---|---|---|
| **G** Phantom graph | 1,829 / 1,859 (98.4%) | 1,566 / 1,567 (99.9%) | 257 / 272 | 3.15 |
| **G′** Phantom, each star treated as uncatalogued | 1,824 / 1,859 (98.1%) | 1,564 / 1,567 (99.8%) | 252 / 272 | 3.15 |
| **T** Period and transit time only, no geometry | 1,647 / 1,859 (88.6%) | 1,514 / 1,567 (96.6%) | 186 / 272 | 20.78 |
| **B** Sky cone, brightness-scaled radius | 1,574 / 1,859 (84.7%) | 1,445 / 1,567 (92.2%) | 0 / 272 | 2.17 |
| **A** Sky cone, 60″ (the usual quick check) | 802 / 1,859 (43.1%) | 738 / 1,567 (47.1%) | 0 / 272 | 0.89 |

| NASA group (Kepler KOIs in the graph) | Phantom flags a plausible source on another star |
|---|---|
| Confirmed planets | **0 of 2,741** |
| Current planet candidates | 1 of 1,764 (KOI-3132.01) |
| False positives where pixel data showed the light off the target | 759 of 1,693 (45%) |
| ... of which DR25's own ephemeris match did *not* flag | 16 of 905 |

Phantom can only name a source that has a catalogued signal, so read the centroid row as a lower bound. For stars that are not in the graph, Phantom estimates each season's detector position from catalogued neighbours: in leave-one-out tests, 98% land within 2 pixels. Median answer time is 25 ms in embedded Python.

**Browser and CLI agree.** 38 Playwright checks drive the live site on Relate WASM. Every worked example's verdict equals the CLI's evidence report for the same inputs. The TESS tab gives the CLI's verdict, explanation and match list word for word on 726 TOIs. Details: [docs/evaluation.md](docs/evaluation.md).

</details>

## Setup and run

**No install:** [sankalp2515.github.io/phantom](https://sankalp2515.github.io/phantom/) runs everything in your browser. The first visit builds each graph once (Kepler about 11 s, TESS about 3 s), and later visits reopen it from browser storage.

| Open this | Expected result |
|---|---|
| [002711606-01](https://sankalp2515.github.io/phantom/app.html?ex=column) | **Contamination suspected.** KIC 3339563, 1,990″ away, same CCD column in 4 of 4 seasons; the graph walk and the retrospective benchmark |
| [TOI-3063.01](https://sankalp2515.github.io/phantom/app.html?ex=toi3063) | **Contamination suspected** (a lead). A Gaia DR3 eclipsing binary 4.5″ away, on the same clock; links to the ExoFOP and Gaia records, the next transit times, the light-curve check |
| [KOI-3132.01](https://sankalp2515.github.io/phantom/app.html?ex=koi3132) | **Contamination suspected** from KIC 9541127, 132″ away; the evidence report with the archival light-curve comparison |

**From a clone** (Python 3.10+, no API key; both graphs are in the repo):

```bash
git clone https://github.com/sankalp2515/phantom && cd phantom
python -m venv .venv && source .venv/bin/activate     # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -e .                             # core: pins relate-db==1.6.0

phantom verify                                         # 22 checks of this README's claims, a few seconds
phantom vet --signal 002711606-01                      # a source 1,990" away, along a CCD column
phantom tess --toi 3063.01                             # a live TESS candidate
```

Expected output of `phantom vet --signal KOI-3132.01`:

```
VERDICT: CONTAMINATION SUSPECTED
  Matches KEB-009541127-pri on KIC 9541127 (1:1 period, 0.333 / 0.125 sigma) through Direct-PRF, 132" away. (KIC 9541295 already lists 009541295-01 at this period.)

  Suspected source: KIC 9541127 (KEB-009541127-pri, Kp 12.56), 132" away
  Route: Direct-PRF: its light spreads across the sky onto your star
```

and of `phantom tess --toi 3063.01`:

```
TOI-3063.01 (TFOPWG: PC)
VERDICT: CONTAMINATION SUSPECTED
  Gaia DR3 5258610764422238208, a Gaia DR3 eclipsing binary 4" away (closer than one 21" TESS pixel), runs on half
  its period (0.03 sigma) and eclipses at this transit time (0.12 h off, 0.25 sigma over 1370 cycles). It would need
  a 24% eclipse on its own; its measured eclipse is 26%.
```

<details>
<summary><b>More commands, tests and rebuilding the graphs</b></summary>

<br>

```bash
phantom vet --signal KOI-3132.01                       # a current NASA planet candidate
phantom family --kic 7198959                           # RR Lyrae and its echoes
phantom report --signal 002711606-01                   # a shareable evidence report
phantom vet --kic 11904151 --period 0.83749133 --epoch 131.574756 --depth 192   # Kepler-10 b: known signal

python -m pip install -e ".[mcp,test]"
python -m pytest -q                                    # add `npm --prefix web ci` first for the browser/CLI parity tests
```

- **Site locally:** `python web/tools/serve.py 8000`, then open `http://localhost:8000/app.html?ex=column`.
- **End-to-end browser tests:** `pip install playwright && python -m playwright install chromium`, then `PHANTOM_E2E=1 python -m pytest tests/e2e` (about 6 minutes).
- **Full evaluations:** `phantom eval` (about 10 minutes), `phantom independent`, `python -m phantom.tess_eval`, `python eval/agent_ab/run.py --score`.
- **Rebuild from the raw inputs:** `phantom build` and `phantom tess-build`; then `python -m phantom.export` (Kepler) and `python -c "from phantom.tess import export_web; export_web()"` (TESS) for the browser snapshots.

</details>

### MCP for agents

**Built in: `phantom-mcp`.** It installs with the `mcp` extra and needs nothing else. It serves six read-only tools on both stores: `vet_candidate`, `vet_known_signal`, `explain_route`, `find_family`, `evidence_report` and `vet_toi`.

```bash
python -m pip install -e ".[mcp]"
claude mcp add phantom -- phantom-mcp                  # or, in any MCP client: { "command": "phantom-mcp" }
```

**Optional: raw read-only Cypher over the same file.** This uses Relate's own MCP server and needs the separate **Relate CLI on your `PATH`** ([install it](https://relatedb.ai/docs/get-started/install/)); `pip install` does not provide it.

```json
{ "mcpServers": { "phantom-cypher": { "command": "relate",
  "args": ["serve", "--mcp", "stdio", "--database", "/absolute/path/to/phantom.rl", "--read-only"] } } }
```

See the [recorded agent runs](docs/agent-demo.md) for an absolute-path setup and prompts. Phantom itself calls no model: the client's own model chooses the tools.

### Verify every claim

`phantom verify` re-runs the headline answers live against your clone. That covers the epoch regression (matching, shifted and missing epochs), the six TESS leads with their half-period controls, the store checksums and counts, and the committed evaluation numbers: **22 checks in a few seconds**, with exit code 1 if any fails. The same is on the site: [Check every claim yourself](https://sankalp2515.github.io/phantom/verify.html).

## Where the data lives

| Path | What it is | Source and terms |
|---|---|---|
| `phantom.rl` | **Relate store** (single file, read-only): the Kepler detector graph | Built by `phantom build` from the inputs below |
| `tess.rl` | **Relate store** (single file, read-only): every TOI and the Gaia DR3 eclipsing binaries within 3′ of one | Built by `phantom tess-build` from `data/tess/` |
| `web/data/graph.json.gz` | **Browser snapshot** of `phantom.rl`: the same rows as JSON, which the page loads into Relate WASM. Not a `.rl` file | `python -m phantom.export` |
| `web/data/tess.json.gz` | **Browser snapshot** of `tess.rl`: the same rows, with its Cypher and constants. Not a `.rl` file | `python -c "from phantom.tess import export_web; export_web()"` |
| `data/ephemmatch/` | DR25 TCEs, KOIs, eclipsing binaries, per-season CCD positions | [EphemMatch](https://github.com/JeffLCoughlin/EphemMatch/tree/9178ff30c5916d3459c63a222abf6f6f42cd713b), MIT (licence included) |
| `data/eval/` | DR25 contamination attributions: the answer key, never loaded into the graph | EphemMatch, MIT |
| `data/nasa/` | Kepler KOI dispositions; positions of the 200,038 Kepler DR25 targets | [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu) |
| `data/tess/` | `toi.csv` (ExoFOP-TESS TOI table, 10 Dec 2026) and `gaia_eb.csv` (Gaia DR3 eclipsing binaries, 4,534) | [ExoFOP-TESS](https://exofop.ipac.caltech.edu/tess/); Gaia DR3, ESA/Gaia/DPAC ([credit](docs/tess.md#gaia-dr3-credit)) |
| `eval/` | Committed evaluation results, including the agent test transcripts | Produced by the scripts above |

Checksums for every input are in [`data/PROVENANCE.md`](data/PROVENANCE.md).

## Limits

- **TESS is checked at the catalogue level.** Its cameras, CCDs and sectors are not yet a graph, so column and readout routes are not tested there. The six TESS matches are leads: which star dims needs an observation.
- **Phantom names catalogued sources only.** A contaminating star with no catalogued signal needs pixel-level centroid analysis.
- **DR25's tolerances** (5σ period and epoch, ±5 columns, a brightness-scaled light-spread radius); Phantom does not refit light curves.
- **Estimated detector positions** for uncatalogued stars can land on the wrong readout output near CCD edges (1.6% of placements in tests).
- **Small screens:** under 600 px the graph walk's labels are too small to read; the verdict and evidence below it read normally.
- **Relate limits we hit:** WASM cannot open a `.rl` file, so the browser loads a snapshot. Pinned to `relate-db==1.6.0` and `@relate/relate-wasm@1.6.0`.

## Credits, licences and AI use

- **Phantom is MIT** ([LICENSE](LICENSE)). Third-party data and software keep their own terms:
  - **Relate WASM** (`@relate/relate-wasm` 1.6.0, bundled in `web/relate/`) is **Apache-2.0** by Neo4j: [`web/relate/LICENSE`](web/relate/LICENSE), with the upstream [`THIRDPARTY-NOTICES.md`](web/relate/THIRDPARTY-NOTICES.md) for the crates it contains. `relate-db` is installed from PyPI under the same licence.
  - **Gaia DR3:** this work has made use of data from the European Space Agency (ESA) mission Gaia, processed by the Gaia Data Processing and Analysis Consortium (DPAC). Credit ESA/Gaia/DPAC. The full acknowledgement and the citations ESA requests are in [docs/tess.md](docs/tess.md#gaia-dr3-credit).
  - **EphemMatch** data are MIT (`data/ephemmatch/LICENSE-EphemMatch-MIT`). NASA Exoplanet Archive, ExoFOP-TESS and MAST (Kepler, TESS QLP and TESS-SPOC light curves) are public archives with their own acknowledgement requests.
- **Method:** Coughlin et al. 2014, AJ 147, 119; Thompson et al. 2018, ApJS 235, 38. Phantom re-implements their matching rules as Cypher over a detector graph. It adds the graph itself, the routes, families, uncatalogued-star placement, the TESS checks, the evidence report, the browser app and the agent tools.
- **Relate capabilities used:** single-file stores opened read-only; embedded Python; WASM with OPFS and transactions; quantified path patterns; the point index; `CALL { … UNION ALL … }`; `PROFILE`; `relate serve --mcp --read-only`.
- **Tools:** Python, `relate-db`, `@relate/relate-wasm`, the `mcp` SDK, pytest, Playwright, Node.js (parity tests), lightkurve and matplotlib (analysis), Google Fonts, GitHub Pages and Actions.
- **AI use:** built with Claude Code (Anthropic), which wrote most of the code and documentation under the author's direction. Reviewed with OpenAI Codex; research and idea selection used ChatGPT and Claude. Phantom calls no model at runtime. Every number in this README comes from the committed scripts, and `phantom verify` rechecks them.
