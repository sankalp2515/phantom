# Phantom for TESS: six open planet candidates with a known eclipsing binary within one pixel-width

TESS is NASA's active planet-hunting survey. Its pixels are 21″ wide, five times Kepler's, so light from a faint neighbouring eclipsing binary often falls inside the target's aperture and looks like a planet's transit. TESS lists every promising signal as a TOI (TESS Object of Interest). The TESS Follow-up Observing Program (TFOP), a network of professional and amateur observers, then spends telescope time deciding which TOIs are real.

Phantom asks one question of each open TOI: **does a catalogued star within 3′ run on the same clock, at the same transit times, and is it bright enough to make this dip?** We checked all 5,219 open TOIs.

## The finding

Six open TOIs have a Gaia DR3 eclipsing binary 4–10″ away, closer than one 21″ TESS pixel-width. (Separation on the sky only: whether both stars fall on the same detector pixel depends on where the pixel boundaries lie, which needs the pixel data.) In each case:

- **The periods agree** within 0.4σ, and for four of the six within 0.05σ, using each catalogue's own stated errors.
- **The eclipses land on the transits.** Gaia's eclipse times, carried forward 460–1,580 orbits to the TESS epoch, fall within 0.1–1.4 h of the TESS transit time (6 h for TOI-5008.01, whose timing error is ±14 h).
- **The binary is deep enough.** Mixed with the brighter target's light, it would need the eclipse depth in the "Needs" column below. Gaia measures eclipses at least that deep, within the 1.5× allowance for Gaia's different filter (TOI-5008.01 needs 19%; Gaia measures 17%).

| TOI | Target (TIC, T mag) | Gaia DR3 eclipsing binary | Separation | Period | Transit-time offset | Needs | Gaia eclipse | Next transit (BJD) |
|---|---|---|---|---|---|---|---|---|
| 3063.01 | 463103749, 12.6 | 5258610764422238208 | 4.5″ | half the binary's (both eclipses) | 0.12 h (0.25σ) | 24% | 26% | 2461386.160 |
| 3143.01 | 384244834, 12.1 | 5853391820057551616 | 10.4″ | same | 0.07 h (0.30σ) | 15% | 19% | 2461388.195 |
| 3258.01 | 369789627, 12.7 | 5190786869949701248 | 5.5″ | same | 0.15 h (0.57σ) | 29% | 27% | 2461386.241 |
| 4870.01 | 446135868, 13.4 | 5409588485596696832 | 5.7″ | same | 0.46 h (0.64σ) | 5% | 9% | 2461385.362 |
| 4876.01 | 458300989, 12.5 | 5352014650847002368 | 6.6″ | same | 1.4 h (0.78σ) | 7% | 11% | 2461388.851 |
| 5008.01 | 150531994, 13.0 | 5958084289208324992 | 6.0″ | same | 6.1 h (0.43σ) | 19% | 17% | 2461387.929 |

When we checked, all six were open "PC" (planet candidate) on ExoFOP, with records last updated between Aug 2024 and Jun 2026. Four have no follow-up light curves recorded, and no ExoFOP comment names a Gaia eclipsing binary. One independent hint: for TOI-4870.01, the TESS pipeline noted a "possible offset on nearby TIC 446135867 (Tmag~15.7)". That is a star of the same brightness as Phantom's binary (estimated T ≈ 15.6), 5.7″ away.

**A seventh, on the target itself.** TOI-3142.01 (TIC 387791274, PC) sits on Gaia DR3 5854299913520272000, an eclipsing binary at 0.0″. The binary's period is exactly twice the TOI's, and its eclipse times match to 0.05 h. TESS sees both of its eclipses and reads them as one transit every half orbit, the usual way an eclipsing binary passes for a planet.

**What we claim:** for each of these six, a known eclipsing binary within one pixel-width explains the dip on period, timing and depth, so it should be checked before any telescope time goes to the planet hypothesis.

**What we do not claim:** that any of them is a false positive. Only a pixel-level or ground-based check can settle that. The "next check" in each report says what to look at and when.

## Checked against TESS's own light curves

The match above uses catalogues only. We then tested it against the TESS photometry (`python analysis/tess_lightcurves.py`, results in `eval/tess_lightcurves.json`), with predictions fixed in advance by Gaia:

- **Alternating depths.** When the binary's period is twice the TOI's, the TOI's "transits" are the binary's primary and secondary eclipses taken in turn, so alternate dips must differ in depth. A planet's dips are all the same depth.
- **A secondary eclipse.** When the periods are equal, the TOI's light curve must also dip at the phase where Gaia saw the binary's secondary eclipse, by the TOI depth times Gaia's secondary-to-primary depth ratio. A planet makes no such dip.

Folding uses the TOI's own TESS ephemeris; only the secondary's phase offset comes from Gaia. The noise is measured by placing the same window at 200 random phases clear of both eclipses, so it includes red noise and detrending residuals. Data: TESS QLP and TESS-SPOC full-frame light curves from MAST, 5 to 10 sectors per target.

| TOI | Test | Gaia predicts | TESS measures | Reading |
|---|---|---|---|---|
| **3063.01** | alternate dips (fold at 3.90 d) | second dip 0.61× the first | **7.3 vs 5.4 ppt: 0.74 ± 0.05×** (5σ from equal) | **The binary's signature is in the TESS light curve.** A planet cannot make alternating depths. |
| 4870.01 | secondary at phase 0.486 | 1,680 ppm | 980 ± 410 ppm (2.4σ; 1.5% of random windows reach it) | Supports the binary; weaker than predicted |
| 3258.01 | secondary at phase 0.258 | 500 ppm | 280 ± 110 ppm (2.6σ; 2.5% of random windows) | Supports the binary; weaker than predicted |
| 4876.01 | secondary at phase 0.632 | 660 ppm | −230 ± 290 ppm | **Not seen**, 3σ below the prediction. Counts against this one. |
| 3143.01 | secondary at phase 0.448 | 280 ppm | below the 700 ppm noise | Not testable with this data |
| 5008.01 | secondary at phase 0.504 | 350 ppm | unusable: the TOI ephemeris does not line up the dips across sectors | Not testable with this data |
| 3142.01 (on the binary) | alternate dips (fold at 2.31 d) | 0.61× | 0.93 ± 0.04× | Both eclipses clearly present; their depth ratio differs from Gaia's (G-band, sparse sampling). Inconclusive on the ratio. |

![TOI-3063.01: the TESS dips alternate in depth, as the Gaia binary's eclipses do](toi3063.png)

So one of the six now has direct TESS evidence for the binary, two more lean towards it, and one leans against it. That is the honest state: Phantom's catalogue screen picks out candidates worth checking, and this check is the kind an observer would run next. The light-curve test is deliberately simple (a median detrend and a fixed window), so a "not seen" or "not testable" is not a clearance.

```
phantom tess --toi 3063.01
```

## How it works

`tess.rl` is a single-file Relate store, built by `phantom tess-build` from two public catalogues:

```
(:Star {id, tic | gaia, ra, dec, mag, loc: point})-[:HAS_SIGNAL]->(:Signal {id, src, period, eperiod, epoch, eepoch, depth, duration, disposition})
```

- **8,074 TOI signals** (every disposition), from the ExoFOP-TESS TOI table.
- **4,534 Gaia DR3 eclipsing binaries** within 3′ of any TOI, with primary and secondary eclipses as separate signals.

One Cypher statement does the search. The point index finds every star within 3′, and the same statement keeps only the signals on those stars whose period and transit time match. The match allows integer period ratios up to 5 and uses each catalogue's own errors, carried forward over the elapsed cycles. Python then checks dilution (could that star, at that brightness, make this dip?) and words the verdict.

A Gaia binary counts as a suspect only when the TOI period equals the binary's, or half of it (the pipeline then folds the primary and secondary eclipses together), because a binary in the aperture shows every eclipse. Other ratios need a period alias in one of the catalogues, so they are reported as leads.

A neighbouring TOI with the same clock is **not** counted as contamination. When two TOIs share a signal, TFOPWG usually keeps one open and retires the other, often by convention (the brighter star's entry is kept), so the catalogue does not say which star hosts the eclipse. Phantom reports these as "same signal as another TOI", unless the target physically cannot host the eclipse.

## Evaluation (`python -m phantom.tess_eval`, results in `eval/tess.json`)

| Check | Result |
|---|---|
| Open TOIs vetted | 5,219 (in 7.5 s) |
| Contamination suspected | **6**, all by a Gaia eclipsing binary within one pixel-width |
| Eclipsing binary at the target's own position | 1 (TOI-3142.01) |
| Leads that need a period alias (Gaia binary matches the timing at a 1:4 or 1:5 ratio) | 2 (TOI-3064.01, TOI-3698.01) |
| Same signal as another TOI (host star unresolved) | 69 |
| Control: same TOIs, transit times moved by half a period | **0** contamination suspected (1 same-signal, 4 conflicting) |
| TFOPWG cases whose comment names the true source, when that star is in the graph | **12 of 15** re-found on the named star, without reading the comment |

The three misses are fair. TOI-5055.01's named source has a period 0.3% different. TOI-635.01 and TOI-638.01 are false alarms caused by a shared instrument artefact, so their periods differ slightly.

## Limits

- **Only catalogued signals are checked.** Most TESS false positives are found by ground-based photometry on stars no catalogue lists as variable; Phantom cannot see those. "No known conflict detected" means exactly that.
- **Only Gaia's catalogued binaries.** Gaia DR3 classified about 2.2 million eclipsing binaries from its sparse sampling; many faint or shallow binaries are not in it. `python -m phantom.tess_fetch` refreshes both catalogues (it resumes if interrupted).
- **Dilution is approximate.** It uses Gaia G − 0.5 as a TESS magnitude.
- **Gaia's times are older than TESS's.** Gaia's eclipse times are referenced to 2014–2017 and carried forward with Gaia's own period error. The timing column states the error used.

## Sources

ExoFOP-TESS TOI table (downloaded 2026-12-10). Gaia DR3 `vari_eclipsing_binary` (Mowlavi et al. 2023) joined to `gaia_source`, via the ESA Gaia archive. Checksums are in `data/PROVENANCE.md`. Light-curve check: TESS QLP (Huang et al. 2020) and TESS-SPOC (Caldwell et al. 2020) full-frame light curves from MAST, via lightkurve.

## Gaia DR3 credit

Gaia DR3 data are used here under ESA's terms: free to use, with credit to **ESA/Gaia/DPAC**. As ESA's [credit and citation instructions](https://gea.esac.esa.int/archive/documentation/GDR3/Miscellaneous/sec_credit_and_citation_instructions/) request:

> This work has made use of data from the European Space Agency (ESA) mission *Gaia* (https://www.cosmos.esa.int/gaia), processed by the *Gaia* Data Processing and Analysis Consortium (DPAC, https://www.cosmos.esa.int/web/gaia/dpac/consortium). Funding for the DPAC has been provided by national institutions, in particular the institutions participating in the *Gaia* Multilateral Agreement.

Citations requested by ESA, with the paper for the catalogue Phantom reads:
- Gaia Collaboration, Prusti et al. 2016, *The Gaia mission*, A&A 595, A1, doi:10.1051/0004-6361/201629272 ([ESA bibliography](https://gea.esac.esa.int/archive/documentation/GDR3/bib.html), [arXiv:1609.04153](https://arxiv.org/abs/1609.04153))
- Gaia Collaboration, Vallenari et al. 2023, *Gaia Data Release 3: Summary of the content and survey properties*, A&A 674, A1, doi:10.1051/0004-6361/202243940 ([arXiv:2208.00211](https://arxiv.org/abs/2208.00211))
- Mowlavi et al. 2023, *Gaia Data Release 3: The first Gaia catalogue of eclipsing-binary candidates*, A&A 674, A16, doi:10.1051/0004-6361/202245330 ([arXiv:2211.00929](https://arxiv.org/abs/2211.00929)): the `vari_eclipsing_binary` table
