# Phantom engineering backlog

Claude Code can use the item IDs below to post fixes with verification. Close an item when its acceptance criteria have been demonstrated on the current revision. Keep the dated evaluations so the team can track which evidence changed.

## Evaluation 01 · December 10, 2026 IST · core engine

**Gate: GO on scope and implementation. HOLD contest release and market pilot.**

The locked workflow screens Kepler transit-like signals for plausible contaminating sources, shows detector and timing evidence, and gives observers and discovery agents a defensible next action. The latest scope makes decision revision a supporting feature. The current product is a deterministic vetting engine plus CLI. A typed MCP surface and a tested call from an agent would make the same engine useful in agent workflows. The contest also accepts apps and tools that use Relate meaningfully.

| Review area | Evidence and assessment |
|---|---|
| Product and judge fit | Use one real case to show that a source 55 arcminutes away shares the target's detector column in all four seasons. The physical topology is a distinctive problem and a strong reason for Relate. |
| Backend and science | Live read-only CLI returned source `004150611-01` first for `004914709-01`; the path query reported the two rows and same column for four seasons. Outside-field abstention and input validation failed initial review. |
| System and database | A roughly 54 MiB single-file store, indexed stars and detector columns, bounded five-hop Cypher, and Python physics/ranking suit a local read-only workload. Hosted concurrency, catalogue upgrades, bounded memory, and warm/cold latency still need measurements. |
| QA and operations | CLI entry points run. The build was changing during review. No pytest suite was runnable in the existing project environment at the initial checkpoint. Public install, browser, agent client and contest submission are separate verification gates. |
| Competition | The gallery lists 338 entries. Second Witness is ahead on shipped browser/CLI/MCP parity and reported user feedback. Groundwork is ahead on external holdout and agent A/B evidence. Phantom's Kepler angle and hardware-path evidence are differentiated. |

## Evaluation 02 · December 10, 2026 IST · CLI and MCP

**Gate: protocol integration passes the historical case. HOLD release on shared input and evidence handling.**

- At `7ff0d3d` plus the MCP work in progress, a real stdio MCP client discovered four tools. `vet_known_signal` reproduced the CLI verdict and first suspect. `vet_candidate` still returned “no known conflict detected” outside the field and a division error for zero period. `find_family(limit=-1)` returned 335 rows. PH-01 remains open. PH-04 now has protocol evidence. A discovery-agent run, strict bounds and interface parity for real candidate input remain open.
- On a copied 54 MiB store, the embedded Python client found 19,803 stars, 23,155 columns and 48,790 signals. One warm process over 100 historical lookups measured 17.9 ms p50 and 26.7 ms p95 after a roughly 1.0 s graph open on this Windows machine. These timings exclude server, process, network and UI overhead.
- The saved benchmark recorded 1,829/1,859 top-1 agreement with published rows. Filtering the saved results to upstream flag 0 gives 1,566/1,567 agreement, including 101/101 clean column-anomaly cases. The latter confirms implementation agreement inside the method's historical sample. It does not establish new-candidate accuracy. The 259 flag-1 and 16 flag-3 rows do not identify a true parent. The saved independent comparison flags 16/905 in the centroid-offset cohort without the ephemeris-match flag. [DR25 Table 8](https://archive.stsci.edu/files/live/sites/mast/files/home/missions-and-data/kepler/_documents/Thompson_2018_ApJS_235_38%281%29.pdf#page=43)
- KIC 5689121 can be run with the public fit and supplied astrometry. The current result has four estimated placements and no matching catalogue source. Keep evidence limits visible and distinguish this from the unresolved scientific origin of the dip. Either resolve the KIC from an explicitly versioned source or make the required astrometry part of the typed interface. [Public investigation](https://kuber.studio/planethunt/)
- First Call sets a higher proof bar for the software: its entry describes link-by-link checks against source agencies, plain-Python parity, an agent test with a committed answer key, and a public demo. Those are concrete release gaps to close alongside Second Witness's interface parity. [First Call](https://devpost.com/software/first-call) · [Second Witness](https://devpost.com/software/second-witness-erj8w2)

## Evaluation 03 · December 10, 2026 IST · benchmark stress test

**Gate: GO on the topology and candidate-triage claim. HOLD broader accuracy claims and release.**

| Same 1,567 DR25 flag-0 rows | Global timing and depth | Phantom graph and physical ranking |
|---|---:|---:|
| Published parent first | 1,514 | 1,566 |
| Published parent in top five | 1,566 | 1,567 |
| Mean distinct candidate stars per signal | 22.27 | 3.29 |
| Published parent first in named column-anomaly cases | 100 / 101 | 101 / 101 |

Phantom used about 85% fewer candidate stars in this replay. The clearest value is fewer physically plausible paths to inspect and a concrete reason for each surviving source. The strong timing baseline also means the cone-only gap overstates the practical advantage of the full system. The test uses the same DR25 fitting method as the list of published parent attributions. It demonstrates retrospective method agreement and candidate reduction. A flat implementation with equivalent topology is still required to compare database implementations.

Reproduce with `python -m eval.compare_timing --db phantom.rl`. Use `--limit 12` for a short setup check. [Benchmark runner](eval/compare_timing.py)

## Evaluation 04 · December 10, 2026 IST · WASM engine

**Gate: GO on cross-runtime feasibility. HOLD the browser release.**

- Ran the actual Relate WASM engine under Node against the generated browser snapshot. Python and WASM returned matching classifications and rankings for two historical positives, KOI-5005.01, the sourced KIC 5689121 fit, and an outside-field control. RR Lyrae family IDs and counts also matched. The outside-field case still needs the correct classification in both runtimes.
- Importing and indexing the full browser snapshot took **34.5 seconds** in this Node run. The gzip download is about 2 MiB. The timing excludes any network transfer and is evidence of startup work, separate from a browser cold-load measurement.
- The static WASM architecture distributes compute to each user and removes a shared web query server. The main risks are initial build time, per-tab memory, cache invalidation, and JavaScript/Python policy drift. Share versioned fixtures and verify the output fields that guide observer action.
- A brand-new local clone of `7ff0d3d` installed into a fresh venv and replayed the 3,293″ historical case. That commit advertises `phantom-mcp` but does not contain its entry-point module. Verify the actual release commit with the MCP extra and static frontend on a clean clone.

## Evaluation 05 · December 10, 2026 IST · browser worker and release copy

**Gate: browser engine returns real evidence. HOLD release copy and cold-path polish.**

- In fresh Chrome on loopback, the dedicated worker opened OPFS, imported the full snapshot, and became query-ready in **14.46 s**, including **14.25 s** in the worker's import stage. The first historical vetting query took **538 ms** and returned `004150611-01`. Browser cold time includes the local load and underrepresents a fresh internet transfer. The outside-field control still returned “no known conflict detected.”
- The browser scorecard leads with “right source star first” on all 1,859 rows and a 60″ cone comparison. Replace that headline with the same-cohort global timing comparison and candidate reduction in Evaluation 03. Keep the all-row number under historical method agreement, and publish centroid-only 16/905 separately.
- The OPFS store uses a fixed name and treats any existing Star node as proof of readiness. Version the cache by loaded snapshot, verify expected counts/schema, and ensure a failed import is rolled back or discarded before a retry. When a second tab cannot open the same local store, give it an explicit fallback and verify its cold path.

## Evaluation 06 · December 10, 2026 IST · browser flow and release fixes

**Gate: judge workflow works locally. HOLD public release and pilot on the remaining criteria.**

- Fixed the browser message collision that replaced a catalogued signal ID with the worker request number. Chrome now returns a live result for the column preset, ranks `004150611-01` for a manually entered `004914709-01`, and opens the RR Lyrae family.
- Fixed the outside-field abstention and period, depth and epoch numeric guards in the Python and WASM engines. Six focused tests passed. The CLI and a real MCP client now return explicit missing-coverage or validation results for the previous failures. A browser without detector positions shows that the detector route is unavailable.
- Bounded the MCP family response and tested both the invalid-limit error and a ten-row result with the full 336-candidate count. A full agent reasoning workflow remains to be demonstrated.
- Next release checks are publication-ready benchmark wording, catalogue identity and timing bypass semantics, snapshot verification, the clean checkout of the intended release, and the public demo/repo. Earlier findings above record the behavior before these fixes.

## Evaluation 07 · December 10, 2026 IST · updated vetting and benchmark

**Gate: continue with the release candidate. HOLD on unresolved scientific labels and submission verification.**

- At `a00e75f` the six regression tests still pass. The revised evaluator completed a 35-row smoke run with a global timing arm, bounded geometry for the cone baselines, and separate flag-0 counts. The companion runner reuses that timing implementation and reproduced the full 1,567-row table from Evaluation 03 against a copy of the rebuilt store.
- The known-signal branch still reports catalogue identity for a phase-mismatched input. Retest `phantom vet --kic 4914709 --period 8.6530309 --epoch 137`. Use the period and phase from the corresponding catalogue signal as a positive control in both engines. PH-01 stays open.
- The browser and real MCP client passed the original missing-coverage case after the fix. Chrome also passed the zero-period check and now reports why a detector route is unavailable. The MCP family response rejects negative limits and returns an explicit total alongside the capped list.
- The expanded suite initially found an out-of-field reflection calculation that could produce an invalid latitude. After the working-tree fix landed, the edge case passed on its own and the full suite passed **14/14**, including the Python/WASM comparison.

## Evaluation 08 · December 10, 2026 IST · data provenance

**Gate: PASS on real catalogue inputs for the core demo.**

- Compared all five bundled EphemMatch input tables and both reference files against upstream commit `9178ff30c5916d3459c63a222abf6f6f42cd713b`. All seven matched after newline normalization. This covers measured or fitted signal records, seasonal detector geometry, and the published retrospective labels. The graph builds from the input tables; the evaluation files supply reference answers to the evaluator. [Pinned EphemMatch source](https://github.com/JeffLCoughlin/EphemMatch/tree/9178ff30c5916d3459c63a222abf6f6f42cd713b)
- The NASA snapshots contain 9,564 KOI rows and 200,038 DR25 target rows. A live NASA TAP query matched the bundled KOI-3132.01 disposition, period and depth: candidate, 0.536650319 days, and 41.9 ppm. Historical demo `002711606-01` has distinct records in the signal input and DR25 reference output, with KIC 3339563 identified at a separation of 1,990″. [NASA KOI archive](https://exoplanetarchive.ipac.caltech.edu/docs/koi_comment_flags.html) · [DR25 study](https://archive.stsci.edu/files/live/sites/mast/files/home/missions-and-data/kepler/_documents/Thompson_2018_ApJS_235_38%281%29.pdf#page=43)
- The KIC 5689121 scenario comes from a public fit to Kepler photometry and historical astrometry. Phantom derives its seasonal detector positions from other catalogued stars. The public fit, estimated positions, and deliberate invalid-input controls must be labelled separately in the demo. [Public fit and astrometry](https://kuber.studio/planethunt/)
- Lead with the combination of real catalogue records, inspectable detector paths, and reproducibility. Second Witness also uses real astronomical observations, so real data alone is shared competitive ground. [Second Witness](https://devpost.com/software/second-witness-erj8w2)

## Evaluation 09 · December 10, 2026 IST · live agent

**Gate: PASS on live agent use through Codex. Claude's fresh-session authentication and the public recording remain open.**

- A fresh Claude Code CLI session returned an expired-login error. The first Codex run connected to Phantom but required approval for tools with missing read-only metadata.
- Added read-only, non-destructive, idempotent and local-scope MCP annotations to the four tools. A fresh Codex run then completed `vet_known_signal` and chose to call `explain_route` with the returned source. It reported KIC 3339563, the 1,990″ separation, four shared-column seasons, and an archival pixel follow-up. The prompt contained only the candidate's ID and workflow request. [Verified live demo and replay instructions](docs/agent-demo.md)
- The demo script now calls for the two real MCP calls. Use either an independently working Claude session or the verified Codex workflow when recording. The browser remains the no-login judge path.
- A second fresh Codex run called `vet_candidate` using the published KIC 5689121 fit, received no known catalogue conflict and distinguished four estimated placements. It recommended checking quarter-by-quarter target-pixel difference images. [Published fit](https://kuber.studio/planethunt/)

## Evaluation 10 · December 10, 2026 IST · clean judge checkout

**Gate: PASS on the local clean build and demo. HOLD on public delivery.**

- A fresh local clone of `85c5f60` installed Python extras in a new venv and ran `npm ci`, the KOI and detector CLI examples, and the RR Lyrae family. All **14 tests passed**, including Python/WASM parity.
- A fresh Chrome profile opened the checked-out static build at `/?ex=column`. Relate WASM built the full graph in 16.3 s on loopback. The page returned KIC 3339563 at 1,990″ without a login or key.
- The reviewed repo had no remote configured. The README's placeholder URLs have been replaced with tested local instructions. The local build passes do not verify a public repo, GitHub topic, deployed demo, or recorded video. Close PH-03 only against the real public submission URLs.

## P0 · Release blockers

### PH-01 · Validate inputs and abstain when evidence is missing

**In progress.** Outside-field abstention and numeric period/depth/epoch guards have been fixed and retested. A period-only own-catalog check can still label a phase-inconsistent input a known signal. The RR Lyrae period-only exception can still be represented as an epoch match.

**Acceptance criteria**

- CLI, browser API and MCP call the same validator. Reject nonfinite values, nonpositive periods or depths, invalid coordinate pairs/ranges and conflicting epoch arguments with a structured error or a clean nonzero CLI exit.
- Zero detector placements and no independent positive route produce `insufficient evidence`. Distinguish measured, estimated, partial and unavailable coverage. Surface which seasons and mechanisms were checked.
- Catalogue identity requires compatible one-to-one timing when the user supplies an epoch. Missing or waived timing remains explicit and supplies no corroboration. No outcome implies a confirmed planet.
- User-facing copy says it searches catalogued sources and reports the graph's coverage. The 200,000-star mission count is separate from the roughly 19,800 stars currently indexed for vetting. DR25 ambiguous-parent rows and current candidate uncertainty remain explicit in the browser and video.

### PH-02 · Make the benchmark defensible

The saved 98.4% Hit@1 is agreement with published DR25 rows from the procedure Phantom reimplements. Some rows have uncertain parent attribution. The estimated-position arm can reuse the test star as a fit neighbour, and the magnitude-scaled cone has a fixed declination cutoff independent of the claimed radius.

**Acceptance criteria**

- Report scores for known-parent labels separately from ambiguous/mixed rows and show declared per-mechanism denominators. Label the full-row replay as method agreement.
- Compare the same cases with an exact brightness-scaled cone and a competitive global timing or flat-topology comparator. Publish top-1/top-5, baseline assumptions, candidate counts and coverage of the label cohort. Separate the benefit of physical topology from the choice of database.
- Exclude test stars from position estimation. Use parent/family-disjoint cohorts for claims of held-out generalization. Count unavailable estimates with an explicit denominator.
- Report the external KOI centroid-only subset separately from overlapping ephemeris labels, with counts and limitations. Include a false-alarm or control cohort and make scope explicit.
- Regenerate machine-readable output from a documented command against the shipped store. The evaluator keeps answer labels outside the product graph and manifests the input versions.

### PH-03 · Make the judge path runnable and inspectable

**Acceptance criteria**

- From a fresh checkout and documented Python version, run the historical case, family query and browser demo using a version-pinned runtime and the included or verified-download graph. The core path requires zero API keys and an offline replay.
- The historical case ranks `004150611-01` first for `004914709-01`; graph evidence includes the four seasons and the approximate 3,293 arcsecond sky separation. Browser and CLI agree on the result.
- The public GitHub repository has the `relate` topic, README, method and data-source attribution, license terms for redistributed inputs, AI-use disclosure and accessible demo. Verify the video or live demo from a clean judge session. The rules deadline is December 12 at 7:30 a.m. IST.

## P1 · Competitive completeness

### PH-04 · Give agents one typed, read-only evidence tool

**Acceptance criteria**

- One MCP client discovers and calls `vet_candidate` end to end using the shared vetting code. The historical graph result and a current public candidate return the same verdict, source, coverage and limitations as the CLI for equivalent inputs. Stub or generic Cypher access alone earns no completion credit here.
- The response states schema/data version, epoch scale and depth units. Include source IDs, typed route evidence, timing residuals, missing information and stable error codes. Publish the client transcript and distinguish an actual agent run from a protocol smoke test.
- Expose only bounded, read-only operations by default. Reject negative and oversized family limits and report counts before and after truncation. For a hosted demo, keep writes and the arbitrary-query endpoint out of the public interface and protect diagnostics. Test invalid and oversized arguments without returning stack traces.

### PH-05 · Make each suspect and family traceable

**Acceptance criteria**

- Canonicalize or disambiguate repeated catalogue IDs. Return observation aliases and preserve observations, and break ties deterministically by stable IDs.
- Return detector season, channel/output, target and source rows/columns, column hops, measured/estimated flag and provenance for the route supporting each verdict. Make timing bypass visible.
- Separate live candidate echoes, unique stars and published DR25 family rows. Initial RR Lyrae run returned 336 possible signals on 274 stars; published rows and computed candidates are distinct populations. Explain which graph paths and physical checks explain inclusion. Preserve counts and ordering across CLI/browser/MCP where all are supported.

### PH-06 · Make the end-to-end demo and evaluation reproducible

**Acceptance criteria**

- The maintained test suite covers historical source recovery, missing/invalid input, current candidate, unknown star, duplicate ID, abstention and tool parity. CI runs core tests from a clean environment and distinguishes the larger research benchmark.
- Browser review checks the data and interaction only: readable classification, route, uncertainty, source link and explicit field errors, with a functional keyboard path. The user leads visual design.
- On a fresh browser profile, measure time to first valid verdict, record transfer and graph-build time, and verify the form remains responsive while the graph loads. Provide a visible progress/failure state and a tested fast path if a full cold load delays the judging workflow. Repeat after a snapshot version changes.
- Record the short demonstration after judge setup and benchmark reporting pass. Show the 55-arcminute effect, a real agent invocation or an honestly labelled tool call, and one missing-evidence case.

### PH-07 · Verify safe rebuilds and local deployment boundaries

**Acceptance criteria**

- Rebuild into a separate file, verify schema, dataset hashes and a probe query, and publish the completed artifact atomically when the live store can be switched. A failed build leaves the previously working store intact.
- Confirm the embedded client ownership and thread model for the actual HTTP/MCP runtime. Prefer a single owner per store or isolated replicas for read-only traffic. Treat hosted writes and catalogue refreshes as new gates.
- Report startup/RSS, warm p50/p95 and behavior under a small parallel judge load with the tested machine and dataset disclosed. Bound result sizes, avoid a cold graph open per request, and include a safe fallback for catalogue or graph faults.

## P2 · Market pilot and growth in workload

### PH-08 · Validate the observer workflow with a real user

**Acceptance criteria**

- A Kepler data user or agent operator submits a candidate independently and explains the evidence and their next action unaided. Compare against their current archive/script workflow and record time, mistaken interpretations and missing evidence.
- Establish versioned snapshots, data update cadence, support for multiple observers and evaluation denominators from real use before a hosted team rollout. Set load targets from measured workload and document the failure and recovery expectations.

## References

- [Locked scope](../hack/06-scope.md)
- [Official judging rules](https://relate.devpost.com/rules)
- [Devpost gallery](https://relate.devpost.com/project-gallery)
- [Second Witness](https://devpost.com/software/second-witness-erj8w2)
- [First Call](https://devpost.com/software/first-call)
- [Groundwork](https://devpost.com/software/groundwork-duek4f)
- [Relate agent guide](https://relatedb.ai/docs/guides/agents/drive-relate-from-an-agent/)
- [Relate Python client](https://relatedb.ai/docs/guides/embed/python/)
- [Relate process and store ownership](https://relatedb.ai/docs/guides/operate/two-processes-one-store/)
- [EphemMatch reference](https://github.com/JeffLCoughlin/EphemMatch)
