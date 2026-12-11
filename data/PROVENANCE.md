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

## Gaia DR3 credit

Gaia DR3 data are used here under ESA's terms: free to use, with credit to **ESA/Gaia/DPAC**. As ESA's [credit and citation instructions](https://gea.esac.esa.int/archive/documentation/GDR3/Miscellaneous/sec_credit_and_citation_instructions/) request:

> This work has made use of data from the European Space Agency (ESA) mission *Gaia* (https://www.cosmos.esa.int/gaia), processed by the *Gaia* Data Processing and Analysis Consortium (DPAC, https://www.cosmos.esa.int/web/gaia/dpac/consortium). Funding for the DPAC has been provided by national institutions, in particular the institutions participating in the *Gaia* Multilateral Agreement.

Citations requested by ESA, with the paper for the catalogue Phantom reads:
- Gaia Collaboration, Prusti et al. 2016, *The Gaia mission*, A&A 595, A1, doi:10.1051/0004-6361/201629272 ([ESA bibliography](https://gea.esac.esa.int/archive/documentation/GDR3/bib.html), [arXiv:1609.04153](https://arxiv.org/abs/1609.04153))
- Gaia Collaboration, Vallenari et al. 2023, *Gaia Data Release 3: Summary of the content and survey properties*, A&A 674, A1, doi:10.1051/0004-6361/202243940 ([arXiv:2208.00211](https://arxiv.org/abs/2208.00211))
- Mowlavi et al. 2023, *Gaia Data Release 3: The first Gaia catalogue of eclipsing-binary candidates*, A&A 674, A16, doi:10.1051/0004-6361/202245330 ([arXiv:2211.00929](https://arxiv.org/abs/2211.00929)): the `vari_eclipsing_binary` table

Other inputs keep their own terms: the EphemMatch data are MIT (`data/ephemmatch/LICENSE-EphemMatch-MIT`); NASA Exoplanet Archive, ExoFOP-TESS and MAST data are public archives with their own acknowledgement requests; the bundled Relate WASM engine is Apache-2.0 (`web/relate/LICENSE`, with `web/relate/THIRDPARTY-NOTICES.md`).
