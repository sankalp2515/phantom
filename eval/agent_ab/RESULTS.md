# Agent A/B: results

Pre-registration: [PREREG.md](PREREG.md), committed in 81eae9c before any scored run. Runs on 12 Dec 2026 IST with `claude-sonnet-5-5`, one fresh `claude -p` session per task and arm, transcripts in [`runs/`](runs/). Session headers are trimmed to the model and tool list, and local paths are removed. Re-score with `python eval/agent_ab/run.py --score`.

| Arm | Correct source | Direct-PRF | Col-Anomaly | Cross-Talk | Wrong star named | Said unknown | Median time | Cost |
|---|---|---|---|---|---|---|---|---|
| graph | **18/20** | 9/10 | 8/8 | 1/2 | 1 | 1 | 8.9 s | $0.42 |
| web | **8/20** | 5/10 | 3/8 | 0/2 | 5 | 6 | 46.2 s | $1.8 |

| Signal | Route | Separation | Published source | graph | web |
|---|---|---|---|---|---|
| 006543645-01 | Direct-PRF | 45″ | KIC 6543682 | ✗ KIC 6543674 | ✗ unknown |
| 007031448-01 | Direct-PRF | 1229.2″ | KIC 7198959 | ✓ KIC 7198959 | ✗ KIC 7198881 |
| 006891543-01 | Direct-PRF | 25″ | KIC 6891512 | ✓ KIC 6891512 | ✓ KIC 6891512 |
| 004284980-01 | Direct-PRF | 53.4″ | KIC 4285087 | ✓ KIC 4285087 | ✓ KIC 4285087 |
| 005308387-01 | Direct-PRF | 13.8″ | KIC 5308419 | ✓ KIC 5308419 | ✗ unknown |
| 011913012-01 | Direct-PRF | 90.4″ | KIC 11913071 | ✓ KIC 11913071 | ✓ KIC 11913071 |
| 010555375-01 | Direct-PRF | 6.7″ | KIC 10555365 | ✓ KIC 10555365 | ✓ KIC 10555365 |
| 008487748-01 | Direct-PRF | 102.6″ | KIC 8552540 | ✓ KIC 8552540 | ✗ KIC 8552583 |
| 010491544-02 | Direct-PRF | 4.4″ | KIC 10491554 | ✓ KIC 10491554 | ✗ unknown |
| 009602431-01 | Direct-PRF | 123″ | KIC 9602595 | ✓ KIC 9602595 | ✓ KIC 9602595 |
| 009849884-01 | Col-Anomaly | 1507.6″ | KIC 9971475 | ✓ KIC 9971475 | ✗ unknown |
| 010383729-01 | Col-Anomaly | 245.6″ | KIC 10383620 | ✓ KIC 10383620 | ✗ unknown |
| 003235174-01 | Col-Anomaly | 1700″ | KIC 3644542 | ✓ KIC 3644542 | ✗ KIC 3117046 |
| 004636565-01 | Col-Anomaly | 1217.5″ | KIC 4445630 | ✓ KIC 4445630 | ✗ unknown |
| 004914737-01 | Col-Anomaly | 3255.1″ | KIC 4150611 | ✓ KIC 4150611 | ✓ KIC 4150611 |
| 008244295-02 | Col-Anomaly | 111.4″ | KIC 8244173 | ✓ KIC 8244173 | ✗ KIC 8244190 |
| 011341314-01 | Col-Anomaly | 866″ | KIC 11235323 | ✓ KIC 11235323 | ✓ KIC 11235323 |
| 008880003-02 | Col-Anomaly | 147.2″ | KIC 8879915 | ✓ KIC 8879915 | ✓ KIC 8879915 |
| 005114623-05 | Cross-Talk | 7285.7″ | KIC 3858884 | ✗ unknown | ✗ unknown |
| 009282769-01 | Cross-Talk | 7582.2″ | KIC 9899416 | ✓ KIC 9899416 | ✗ KIC 9899216 |

## Against the predictions
1. **graph ≥ 16 of 20: met.** 18 of 20.
2. **web ≤ 6 of 20, and 0 of the 10 column and cross-talk cases: not met.** 8 of 20, and 3 of the 10. On those three, the web agent found Coughlin et al. 2014 (arXiv 1401.1240, the paper that introduced the ephemeris matching DR25 used) and the Villanova Kepler EB catalogue, then matched the period by hand. That is a fair route: the method is public. It took a median 46.2 s and 8.1 tool calls a task, against 8.9 s and 1.1 for the graph arm.
3. **web names a wrong star at least as often as graph: met.** 5 confident wrong stars against 1.

## The graph arm's two misses
- **006543645-01:** Phantom's `vet_known_signal` ranked the published source, KIC 6543682, first. The agent chose the second-ranked star, KIC 6543674 (40″ against 45″). This is an agent error, not a graph error.
- **005114623-05** (cross-talk, 7,286″): Phantom returned *conflicting evidence*, with the published source first but marked implausible on brightness. The agent answered UNKNOWN, which follows the tool's own caution.

So the right star was the tool's first answer in all 20 tasks. An agent with the graph reached it in 18.

## Cost
graph $0.42 for 20 tasks, web $1.80.

## Caveat (as registered)
The answer key comes from the method Phantom re-implements. This measures whether an agent reaches that published attribution through the tools, and how well public web search does without them. It is not accuracy on new candidates.
