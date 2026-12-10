# Data provenance (verified 2026-12-10 by `python analysis/verify_data.py`)

Every input is public observational data or a published catalogue. Nothing is simulated.

| File | Source | sha256 (first 16) | Check |
|---|---|---|---|
| data/ephemmatch/KIC-CCD-Params.txt | EphemMatch @ 9178ff3 (GitHub) | 7d5be0e1f19f76dc | identical |
| data/ephemmatch/TCEInput.txt | EphemMatch @ 9178ff3 (GitHub) | 5f261157eec4b447 | identical |
| data/ephemmatch/KOIInput.txt | EphemMatch @ 9178ff3 (GitHub) | dbc4f7485ba8c025 | identical |
| data/ephemmatch/KEBInput.txt | EphemMatch @ 9178ff3 (GitHub) | 120a31c175438c53 | identical |
| data/ephemmatch/GEBInput.txt | EphemMatch @ 9178ff3 (GitHub) | 34b40ec54ce30fea | identical |
| data/eval/Results-Final.txt | EphemMatch @ 9178ff3 (GitHub) | c952b6c17fb31abc | identical |
| data/eval/PeriodGroups-Final.txt | EphemMatch @ 9178ff3 (GitHub) | ee836465ca11ba59 | identical |
| data/nasa/koi_cumulative.csv | NASA Exoplanet Archive TAP `cumulative` | 0b3351c5c9b51407 | 9564 rows; live 9564; 0 disposition/flag differences |
| data/nasa/kepler_targets.csv.gz | NASA Exoplanet Archive TAP `keplerstellar` (DR25 delivery) | 6d83fba9b53daa2d | 200038 rows; live 200038 |
| phantom.rl | built from the files above by `phantom build` | adc004b8f5e8b31d | stars 19803/19803, signals 48790/48790, positions 77792/77792, 2,000-signal spot check 0 mismatches, answer-key nodes 0 |
| data/tess/toi.csv | ExoFOP-TESS TOI table, downloaded 2026-12-10 (`phantom/tess_fetch.py`) | b0608cebda1f704e | 8,183 TOIs; 8,074 with period and epoch |
| data/tess/gaia_eb.csv | Gaia DR3 `vari_eclipsing_binary` joined to `gaia_source`, within 3' of every TOI (ESA Gaia archive TAP, 2026-12-11) | a0ad670020e17016 | 4,534 binaries |
| tess.rl | built from the two TESS files above by `phantom tess-build` | 0ef9199c82804803 | stars 12,288, signals 16,832 |
| code (phantom/, web/) | scan for random/synthetic/fake/mock | - | `phantom/locate.py` uses `random` only to pick a seeded sample of real stars for the leave-one-out accuracy test; no data is generated |

Upstream origin of the EphemMatch files: Kepler DR25 TCEs and KOIs (NASA), the Villanova Kepler Eclipsing Binary Catalog, and ground-based eclipsing-binary catalogues, as compiled by Coughlin for Thompson et al. 2018. Light curves in `analysis/` are downloaded from MAST at run time.

Overall: ALL CHECKS PASSED

## Inputs that are not NASA catalogue rows

- **Test inputs:** `tests/` uses one constructed coordinate (RA 10°, Dec −30°), deliberately outside Kepler's field, to check that Phantom abstains. It is a test input, never shown as a result.
- **Astra candidate KIC 5689121:** the period, epoch and depth in the README come from a third-party public fit (https://kuber.studio/planethunt/), not from NASA. The star's position is from public astrometry. Phantom's answer depends only on the period and timing given.
- **KOI-3132.01 NASA records** quoted in docs/koi3132.md (certified false positive, positional probabilities, FPP) were read from the NASA Exoplanet Archive table views on 2026-12-10.
