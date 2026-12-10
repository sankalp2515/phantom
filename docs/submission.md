# Devpost submission text (paste into the form)

**Title:** Phantom: is that dip really from your star?

**Tagline (200 chars):** Before you announce a Kepler planet candidate, Phantom walks a Relate graph of the telescope's detector to check whether the dip is another star's light, and shows the route.

## Inspiration
In November 2026 two amateurs working with OpenAI's Codex and Astra searched the Kepler and TESS archives; one search flagged more than 200 Kepler signals, and the strongest candidates went to professional astronomers for review ([OpenAI](https://openai.com/index/searching-for-distant-planets-with-astra/)). Since August 2026, ExoFOP accepts community candidates only after peer-reviewed publication ([guidelines](https://exofop.ipac.caltech.edu/tess/candidate_help.php)). A planet-like dip is easy to find. The hard question is whether it came from the star you are looking at. Kepler watched about 200,000 stars through one shared detector, and light leaks: across the sky, through the optics, and along CCD columns. NASA rejected 2,162 of Kepler's 9,564 candidates because the light came from another star. The quick check everyone uses, a bright star within a minute of arc, cannot see a detector or optics route at all: 272 of the 1,859 Kepler cases with a traced source (about 15%) came that way.

## What it does
Give Phantom a candidate (KIC, period, transit time, depth) and it returns one of five verdicts: known signal, contamination suspected, conflicting evidence, insufficient evidence, or no known conflict detected. It gives a one-sentence reason, the ranked suspected source stars, and the physical route: sky, reflection, a shared CCD column, or readout cross-talk. It never says "planet", and it abstains when it lacks detector coverage. It also works backwards: give it a bright star and it lists every signal elsewhere that star may be producing.

Highlights from the demo:
- **KOI-3132.01**, still a NASA planet candidate, matches a 37%-deep eclipsing binary 132″ away in period and transit time. We then checked the Kepler light curves: KOI-3132.01's folded light curve is a scaled copy of the binary's around the whole orbit (χ² 25.6 vs 106.9 for a planet; three control stars show nothing), and NASA's pipeline had measured the dip's light 4.6″ (about 14σ) off the target. Our analysis, not a NASA disposition.
- A signal whose source is **1,990″ away**: the two stars share a CCD column in all four observing seasons.
- **RR Lyrae** has 336 possible echoes on 274 stars, up to 2.5° away.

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

## Results
The demo runs on published Kepler DR25 signal records, seasonal CCD assignments and NASA catalogue data. In a replay of **1,567 DR25 cases with identified parents**, Phantom put the published source first in **1,566** cases. Global period and transit-time matching with depth ranked it first in **1,514**. Detector topology and the physical checks reduced the average shortlist from **22.27 to 3.29 stars per signal**, about **85% fewer**.

The reference labels stay outside the product graph. They come from the method Phantom reimplements, so this measures historical agreement and candidate reduction. In the separate NASA disposition check, no confirmed planet was flagged among 2,741 archive records in the replay. Phantom flagged 16 of 905 centroid-offset false positives without an ephemeris-match flag. [DR25 and independent checks](../README.md#does-it-work)

## Challenges
- Making the browser honest. WASM cannot open a `.rl` file, so it rebuilds the same graph from a snapshot with the same `CREATE` statements, inside one transaction, cached in OPFS.
- Keeping the evaluation honest. We report the strong timing-only baseline, the ambiguous-parent rows, and the uncatalogued-star case separately.

## What we learned
Once the hardware is modelled as nodes, the physical question "which stars can put light on mine?" turns into a short graph walk. The answer then carries its own evidence.

## What's next
TESS: the same schema with TESS's cameras and CCDs. About 25% of TESS prime-mission candidates turned out to be false positives at follow-up (Guerrero et al. 2021), and tools such as TRICERATOPS already model nearby stars, so Phantom's distinct contribution there would be the far-away detector routes. Plus a pixel-level centroid check for sources with no catalogued signal.

**Built with:** Relate by Neo4j 1.6.0 (single-file store, embedded Python, WASM, OPFS, MCP), Cypher, Python, JavaScript, MCP SDK, Kepler DR25 data (EphemMatch, MIT), NASA Exoplanet Archive.

**AI tools used:** Claude Code (most code and docs, under the author's direction); OpenAI Codex (review); ChatGPT and Claude (research). See README.
