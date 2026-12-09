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

## Reproduce

1. From the repository root, install the MCP extra with `python -m pip install -e ".[mcp]"` in a virtual environment.
2. Configure the agent's stdio server with the **absolute path** to the virtual environment's Python executable, arguments `-m phantom.mcp_server`, and `PHANTOM_DB` set to the **absolute path** to the checked-out `phantom.rl`.
3. Use this prompt:

   > Screen Kepler archival signal 002711606-01 before telescope follow-up. Call Phantom’s vet_known_signal tool, then call explain_route for the likely source it returns. State the verdict, source, separation, seasonal evidence, and next scientific check. Treat the result as a catalogue screen.

4. Capture the two completed tool calls and the short answer. Use the browser demo as the no-login judge path. An AI client uses the operator's existing model access. The Phantom graph and MCP server require no key.
