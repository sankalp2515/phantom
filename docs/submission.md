# Devpost submission text (paste into the form)

**Title:** Phantom: is that dip really from your star?

**Tagline (200 chars):** Before telescope time goes to a planet candidate, Phantom walks a Relate graph to check whether the dip is another star's light. On live TESS candidates it flags six contamination leads.

**Try it (browser, no install, no account, no API key):** https://sankalp2515.github.io/phantom/
- **A dip from 1,990″ away** (about 11 s the first time): https://sankalp2515.github.io/phantom/app.html?ex=column. Expect *contamination suspected*: source KIC 3339563, on the same CCD column in 4 of 4 seasons, with the graph walk Relate ran and the retrospective benchmark under it.
- **TOI-3063.01, an open TESS planet candidate** (about 3 s): https://sankalp2515.github.io/phantom/app.html?ex=toi3063. Expect *contamination suspected* (a lead): a Gaia eclipsing binary 4.5″ away, closer than one TESS pixel, on the same clock and deep enough. Links to the ExoFOP and Gaia records, plus the next transit times.
- **KOI-3132.01, still a NASA planet candidate:** https://sankalp2515.github.io/phantom/app.html?ex=koi3132
- From a clone: `phantom vet --signal 002711606-01`

**Code:** https://github.com/sankalp2515/phantom (public, MIT, topic `relate`). The README follows the same order as this page.

## Pitch
AI can find a planet-like dip in seconds. It cannot tell you whether the dip came from that star. Phantom walks a Relate graph of the Kepler telescope's detector and names the star whose light most likely made the dip, with the route it took, before anyone spends telescope time on it.

**On today's candidates.** We ran it on all 5,219 open TESS Objects of Interest, the live list that the TESS follow-up network observes. Six open planet candidates have a known Gaia DR3 eclipsing binary within one 21″ TESS pixel-width (4–10″ away). In each case the binary's period matches, its eclipses fall on the TESS transit times, and it is deep enough to make the dip. Four of the six have no follow-up light curves recorded on ExoFOP, and no ExoFOP comment names a Gaia binary. A seventh candidate sits on a Gaia eclipsing binary at twice its period. As a control for chance matches, moving every transit time by half a period gives none. These are leads for follow-up: which star actually dims still needs an observation. We then tested the six against TESS's own light curves, with predictions fixed by Gaia: TOI-3063.01's dips alternate in depth (7.3 vs 5.4 ppt, 5σ from equal), exactly as the binary's two eclipses do and as a planet cannot. Two more show a weak secondary eclipse where Gaia predicts it, and one does not. Observers get a watchlist with the next transit times. Try `phantom tess --toi 3063.01`.

## Inspiration
In November 2026 two amateurs working with OpenAI's Codex and Astra searched the Kepler and TESS archives; one search flagged more than 200 Kepler signals, and the strongest candidates went to professional astronomers for review ([OpenAI](https://openai.com/index/searching-for-distant-planets-with-astra/)). Since August 2026, ExoFOP accepts community candidates only after peer-reviewed publication ([guidelines](https://exofop.ipac.caltech.edu/tess/candidate_help.php)). A planet-like dip is easy to find. The hard question is whether it came from the star you are looking at. Kepler watched about 200,000 stars through one shared detector, and light leaks: across the sky, through the optics, and along CCD columns. NASA rejected 2,162 of Kepler's 9,564 candidates because the light came from another star. The quick check everyone uses, a bright star within a minute of arc, cannot see a detector or optics route at all: 272 of the 1,859 Kepler cases with a traced source (about 15%) came that way.

## What it does
Give Phantom a Kepler candidate (KIC, period, transit time, depth) or a TESS Object of Interest (`phantom tess --toi 3063.01`), and it returns one of five verdicts: known signal, contamination suspected, conflicting evidence, insufficient evidence, or no known conflict detected (on TESS it also says when the target itself is a Gaia eclipsing binary, or when another TOI shows the same signal). It gives a one-sentence reason, the ranked suspected source stars, and the physical route: sky, reflection, a shared CCD column, or readout cross-talk. It never says "planet", and it abstains when it lacks detector coverage. It also works backwards: give it a bright star and it lists every signal elsewhere that star may be producing.

Highlights from the demo:
- **KOI-3132.01**, still a NASA planet candidate, matches a 37%-deep eclipsing binary 132″ away in period and transit time. We then checked the Kepler light curves: KOI-3132.01's folded light curve is a scaled copy of the binary's around the whole orbit (χ² 25.6 vs 106.9 for a planet; three control stars show nothing), and NASA's pipeline had measured the dip's light 4.6″ (about 14σ) off the target. Our analysis, not a NASA disposition.
- A signal whose source is **1,990″ away**: the two stars share a CCD column in all four observing seasons.
- **RR Lyrae** has 336 possible echoes on 274 stars, up to 2.5° away.
- **TESS:** TOI-3063.01, TOI-3143.01, TOI-3258.01, TOI-4870.01, TOI-4876.01 and TOI-5008.01 are open planet candidates with a Gaia eclipsing binary 4–10″ away on the same clock. For TOI-4870.01, the TESS pipeline had already seen the light shift toward a star of the same brightness. Phantom gives each one the next three transit times, so an observer knows when to check the binary. In TESS's own light curve, TOI-3063.01's dips alternate in depth like the binary's eclipses (5σ). A fresh Claude agent given only the `vet_toi` tool vetted TOI-4870.01 in one call and told the observer what to check, and when. [docs/tess.md](https://github.com/sankalp2515/phantom/blob/main/docs/tess.md), [watchlist](https://github.com/sankalp2515/phantom/blob/main/docs/tess-watchlist.csv)

## How we built it
The Kepler detector is a graph, so Phantom stores it as one: modules, readout outputs, and 23,155 detector columns chained by `NEXT`. Every star links to the column it landed on each season, and to its catalogued signals. Everything lives in one **Relate** single-file store (`phantom.rl`, committed).

One Cypher statement unions three routes and runs the published DR25 period and transit-time test:
- detector stars via a quantified path `-[:NEXT]-{0,5}-` over hardware nodes;
- sky neighbours via the point index;
- reflection ghosts via `point.withinBBox`.

The same Cypher runs in three places:
- the CLI (embedded Python);
- a read-only MCP server with typed tools for AI discovery agents, next to `relate serve --mcp --read-only` for raw Cypher;
- the browser, on Relate WASM. It builds the graph once inside a transaction, keeps it in OPFS, and shows `PROFILE` on demand.

A test checks that the browser and the CLI return identical verdicts and rankings. For stars that were never Kepler targets, Phantom places them on the detector by fitting the positions of their catalogued neighbours. That works to within 2 pixels 98% of the time.

## How it uses Relate
- **Mode: single file.** `phantom.rl` (54 MB) is committed. The CLI, the MCP server and `relate serve` open it read-only, so judges and agents query exactly the graph we evaluated, with no build step, no server and no way to change it. Every evidence report carries its checksum (`sha256 adc004b8f5e8b31d`).
- **Browser:** Relate WASM cannot open a `.rl` file, so the page builds the same graph from `web/data/graph.json.gz` (exported from `phantom.rl`) in one transaction and keeps it in OPFS. TESS works the same way from `tess.rl`'s snapshot. A parity test checks browser = CLI.
- **Agents:** the MCP tools call the same deterministic Cypher; the model only decides which tool to call and how to explain it. The agent runs in the docs are recordings of real sessions, labelled as such.
- **What the graph models:** `(:Module)-[:HAS_OUTPUT]->(:Output)`, `(:Column)-[:NEXT]->(:Column)` (23,155 columns), `(:Star)-[:IMAGED_ON {season, row, col}]->(:Column)` (77,792 seasonal positions), `(:Star)-[:HAS_SIGNAL]->(:Signal)` (48,790 signals).

## Setup and run
```
git clone https://github.com/sankalp2515/phantom && cd phantom
python -m pip install -e .
phantom vet --signal KOI-3132.01
```
Expected: `VERDICT: CONTAMINATION SUSPECTED`, source KIC 9541127, 132″ away, via Direct-PRF. `phantom report --signal KOI-3132.01` writes the shareable evidence report.

## Where the data lives
`phantom.rl` (Kepler) and `tess.rl` (TESS: 8,074 TOIs and 4,534 Gaia DR3 eclipsing binaries) at the repository root; raw inputs in `data/` (EphemMatch DR25, MIT; NASA Exoplanet Archive) with checksums in `data/PROVENANCE.md`; the browser snapshot in `web/data/graph.json.gz`.

## Results
The demo runs on published Kepler DR25 signal records, seasonal CCD assignments and NASA catalogue data. In a replay of **1,567 DR25 cases with identified parents**, Phantom put the published source first in **1,566** cases. Global period and transit-time matching with depth ranked it first in **1,514**. Detector topology and the physical checks reduced the average shortlist from **22.27 to 3.29 stars per signal**, about **85% fewer**.

**Agent test, pre-registered before it ran:** on 20 held-out signals, a Claude agent with only Phantom's MCP tools named the published source in **18 of 20**. With web search instead, it named it in **8 of 20**, needed 46 s instead of 9 s, and named 5 wrong stars against 1. Phantom ranked the right star first in all 20; both misses were the agent's. ([results](https://github.com/sankalp2515/phantom/blob/main/eval/agent_ab/RESULTS.md))

**One command checks every claim:** `phantom verify` (22 checks, a few seconds). Check every claim yourself: https://sankalp2515.github.io/phantom/verify.html

The reference labels stay outside the product graph. They come from the method Phantom reimplements, so this measures historical agreement and candidate reduction. In the separate NASA disposition check, no confirmed planet was flagged among 2,741 archive records in the replay. Phantom flagged 16 of 905 centroid-offset false positives without an ephemeris-match flag. [DR25 and independent checks](https://github.com/sankalp2515/phantom#does-it-work)

## Challenges
- Making the browser honest. WASM cannot open a `.rl` file, so it rebuilds the same graph from a snapshot with the same `CREATE` statements, inside one transaction, cached in OPFS.
- Keeping the evaluation honest. We report the strong timing-only baseline, the ambiguous-parent rows, and the uncatalogued-star case separately.

## What we learned
Once the hardware is modelled as nodes, the physical question "which stars can put light on mine?" turns into a short graph walk. The answer then carries its own evidence.

## What's next
- Share the six TESS findings with the TESS follow-up network, so they are checked before planet follow-up.
- Model TESS's cameras and CCDs, as we did for Kepler, to find far-away detector routes there too.
- Add a pixel-level centroid check for sources with no catalogued signal.

**Built with:** Relate by Neo4j 1.6.0 (single-file store, embedded Python, WASM, OPFS, MCP), Cypher, Python, JavaScript, MCP SDK, Kepler DR25 data (EphemMatch, MIT), NASA Exoplanet Archive, ExoFOP-TESS TOI table, Gaia DR3 eclipsing binaries (ESA).

**AI tools used:** Claude Code (most code and docs, under the author's direction); OpenAI Codex (review); ChatGPT and Claude (research). See README.
