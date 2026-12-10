# Evidence report

`phantom vet` answers one question: is this dip from the target star, or from another star's light? The person who reviews a candidate before anyone spends telescope time on it needs more than the answer. They need to know what was checked, how solid each part is, which look-alike signals were considered and dropped, and what to check next. `phantom report` writes that down from the same graph query. It adds no new scientific judgement: the verdict, the ranking and the tolerances are the same as `phantom vet`.

```bash
phantom report --signal KOI-3132.01 --out koi3132-report.md      # Markdown, ready to paste or attach
phantom report --signal KOI-3132.01 --json                        # the same fields for a script or agent
phantom report --kic 5689121 --period 13.769448 --epoch-bjd 2455630.245431 --depth 2348 \
               --ra 285.907827 --dec 40.941988 --kepmag 16.332
```

Agents get the same report from the MCP tool `evidence_report`, which returns the structured fields and the Markdown.

## What the report contains

| Section | What it says | Why the reviewer needs it |
|---|---|---|
| Verdict | One of the five verdicts and the one-sentence reason | Unchanged from `phantom vet` |
| Suspected source | The star, its catalogued signal, the route, timing residuals in sigma, depth ratio, and the position angle from the target | The position angle turns "check the centroid" into a prediction someone can test |
| Coverage | For each of Kepler's four seasons: a measured or estimated detector position, or none; the routes searched | Shows what the screen could and could not see |
| Same-period signals ruled out | Every catalogued signal on another star within 10 sigma of the period (1:1), with the reason it was not named: period, transit time, or no route between the stars | Reviewers ask "what about that star with the same period?" The answer is already in the report |
| Uncertainty | Estimated positions, a missing epoch, competing sources, and the limits of a catalogue-only screen | Keeps a "no known conflict" from reading as a clearance |
| Next check | The concrete check to run before follow-up, chosen by verdict and route | The decision the report exists to support |
| Provenance | Graph checksum (matches `data/PROVENANCE.md`), star and signal counts, catalogue source, method, software versions, code revision, and the command that regenerates the report | Two people can regenerate the report and compare. There is no timestamp, so the same inputs give the same file |

## Verified cases

| Case | Verdict | What the report adds |
|---|---|---|
| `002711606-01`, the four-season detector case | contamination suspected | KIC 3339563, 1,990″ away, shares a column in all four measured seasons. The next check says a centroid test cannot point at a source that far away, and that a season-by-season comparison cannot separate the explanations because all four seasons share the column |
| `KOI-3132.01`, a current NASA planet candidate | contamination suspected | KIC 9541127 at position angle 240°. NASA's pipeline measured the in-transit light shifted to the west (266°), 26° from the predicted direction ([write-up](koi3132.md)). The binary's own secondary eclipse is listed as ruled out on timing (24.2 sigma) |
| KIC 5689121, an AI-found candidate with a published fit | no known conflict detected | All four positions are estimated, and the report says so. Kepler-169 e (KOI-505.01, 263″ away) is listed as ruled out because its period differs by 5.9 sigma against DR25's limit of 5. A [public amateur investigation](https://kuber.studio/planethunt/) checked this same star by hand |
| A position outside Kepler's field (RA 10°, Dec −30°) | insufficient evidence | No season has a position, so no detector route was tested. The report names the alternative for TESS targets |
| KOI-3132.01's period with no epoch | insufficient evidence | The match is reported as "period-only", and the next check asks for the epoch |

These cases are in `tests/test_report.py`.

## Limits

- The same-period list covers 1:1 periods only. Harmonic matches that pass DR25's test already appear among the suspects.
- The next checks are fixed rules for each verdict and route. They do not inspect pixels.
- The code revision is read from git when it is available, and is marked when files under `phantom/` have uncommitted changes.
