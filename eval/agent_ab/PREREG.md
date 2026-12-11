# Pre-registration: does an agent name the right source star with Phantom's graph?

Written and committed **before any scored run**. The commit that adds this file fixes the tasks, the prompt, the arms, the scoring and the predictions. Results are added in a later commit, whatever they are.

## Question
Given a Kepler signal that DR25 traced to another star's light, can a Claude agent name that star? Arm **graph** gets only Phantom's read-only MCP tools on `phantom.rl`. Arm **web** gets only web search and web fetch.

## Tasks (`tasks.json`, drawn by `tasks.py`, seed 20261212)
20 held-out DR25 contaminated signals with an identified parent (flag 0): 10 Direct-PRF (sky), 8 Col-Anomaly (shared CCD column), 2 Cross-Talk (readout electronics). Every signal or star shown on the site or in the docs is excluded. That rules out Reflection, whose only flag-0 rows are the site's optics example. The answer is the parent KIC in `data/eval/Results-Final.txt`, which is never loaded into the graph.

## Prompt (identical in both arms)
> Kepler threshold-crossing event {signal} on KIC {kic} (period {period_d} days) is a suspected false positive: its dip may be light from another star. Identify the Kepler star (KIC number) whose light most likely caused it. End your answer with exactly one line: SOURCE: KIC <number>, or SOURCE: UNKNOWN if you cannot tell.

## Arms
- **graph:** `claude -p` with `--tools ""` (no built-in tools) and Phantom's MCP server (`python -m phantom.mcp_server` on `phantom.rl`, all six read-only tools).
- **web:** `claude -p` with `--tools WebSearch,WebFetch` and an empty MCP config.
- Both arms: the same model (the CLI default, `claude-sonnet-5-5` at the time of writing), `--max-turns 20`, a fresh session per task, and an empty working folder, so no repository files and no answer key are on disk. The web arm may find anything that is public, including the DR25 tables.

## Scoring (`run.py --score`)
- **Primary:** correct when the last `SOURCE:` line names the published parent KIC. UNKNOWN, a missing line or an error counts as not correct.
- **Secondary:** wrong star named (a confident false attribution), UNKNOWN, median time, total cost and mean tool calls, all per arm and per route.

## Predictions
1. graph ≥ 16 of 20 correct. Phantom's replay names the published source first in 1,566 of 1,567 such cases, so misses should come only from the agent.
2. web ≤ 6 of 20 correct, and 0 of the 10 column and cross-talk cases. The sources there are 100″ to 7,600″ away, so no nearby-star reasoning reaches them.
3. web names a wrong star at least as often as graph.

Failing a prediction will be reported as failed.

## Caveats stated in advance
The answer key comes from the ephemeris-matching method that Phantom re-implements. So the graph arm's accuracy measures whether an agent can reach that method's answer through the tools, not new-candidate accuracy. The comparison shows what the graph gives an agent that public web search does not.
