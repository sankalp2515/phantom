# Live agent demo

Use the recorded observation `002711606-01`. Give the agent the signal ID without the expected source or verdict. The agent should call `vet_known_signal`, read the source KIC from the result, and pass that KIC to `explain_route`. Ask it to recommend the next scientific check and explain the limits of the catalogue verdict.

## Verified run

On December 10, 2026 IST, a fresh Codex CLI session used the read-only Phantom server and the graph from clean checkout `85c5f60`. The server included the read-only MCP annotations added during verification. Both calls completed. The agent received no expected answer in its prompt.

| MCP call | Returned evidence |
|---|---|
| `vet_known_signal(signal_id="002711606-01")` | **Contamination suspected**. KIC 3339563 is the likely source, 1,990″ away, with a 1:1 period match. |
| `explain_route(kic=2711606, source_kic=3339563)` | The two stars share detector columns in all four seasons, with zero column hops and a separation of 500–501 detector rows. |

The agent recommended checking the archival target pixels folded at the binary’s published eclipse timing before scheduling telescope follow-up. The result is a catalogue screen. The pixel check remains a scientific follow-up task. [Published DR25 attribution](https://archive.stsci.edu/files/live/sites/mast/files/home/missions-and-data/kepler/_documents/Thompson_2018_ApJS_235_38%281%29.pdf#page=43)

A second fresh run supplied the published fit for **KIC 5689121** to `vet_candidate`. The agent received **no known conflict detected**, identified all four detector placements as estimates, and recommended quarter-by-quarter difference imaging of the Kepler pixels. This is a reproducible example of what the agent does when the catalogue screen finds no match and the physical origin remains open. [Public fit and evidence](https://kuber.studio/planethunt/)

## Verified run on a live TESS candidate

On December 11, 2026 IST, a fresh Claude Code session (`claude -p`, model `claude-sonnet-5-5`) ran from a clean clone of `main` at 0e3d64b. Its only tool was Phantom's `vet_toi` (`--strict-mcp-config --allowedTools mcp__phantom__vet_toi`). The prompt named the TOI and asked whether to book telescope time. It did not say what the answer was.

> A TESS planet candidate, TOI-4870.01, is on our list for a night of ground-based follow-up. Before we book the telescope, check with the phantom tools whether its dip could come from another star. Give the verdict, the suspected source and how far away it is, the evidence, and exactly what we should check and when. Treat the result as a catalogue screen.

| MCP call | Returned evidence |
|---|---|
| `vet_toi(toi="4870.01")` | **Contamination suspected.** Gaia DR3 5409588485596696832, an eclipsing binary 5.7″ away, closer than one 21″ TESS pixel: period 1.81191 d against the TOI's 1.81192 d (0.03σ), eclipses 0.46 h from the transit times over 1,432 cycles (0.64σ), needs a 5.0% eclipse, Gaia measures 8.8%. |

One tool call, 21 s, three turns. The agent:
- connected the binary to the ExoFOP comment about a "possible offset on nearby TIC 446135867 (Tmag ~15.7)" and said it is probably the same star;
- said not to book the night for planet confirmation yet. Check the TESS pixels first (difference image or centroid in sectors 62–63), then use resolved photometry to see which of the two stars dips;
- converted the next predicted transits to UT (12, 14 and 16 Dec 2026) and gave a ±1.5 h window from the timing error;
- stated that this is a catalogue screen and that unlisted binaries are not covered.

The TESS light-curve check in [tess.md](tess.md#checked-against-tesss-own-light-curves) later found a weak dip at the binary's secondary-eclipse phase for this TOI (2.4σ), the evidence the agent asked for.

## Reproduce

1. From the repository root, install the MCP extra with `python -m pip install -e ".[mcp]"` in a virtual environment.
2. Configure the agent's stdio server with the **absolute path** to the virtual environment's Python executable, arguments `-m phantom.mcp_server`, and `PHANTOM_DB` set to the **absolute path** to the checked-out `phantom.rl`.
3. Use this prompt:

   > Screen Kepler archival signal 002711606-01 before telescope follow-up. Call Phantom’s vet_known_signal tool, then call explain_route for the likely source it returns. State the verdict, source, separation, seasonal evidence, and next scientific check. Treat the result as a catalogue screen.

4. Capture the two completed tool calls and the short answer. Use the browser demo as the no-login judge path. An AI client uses the operator's existing model access. The Phantom graph and MCP server require no key.
