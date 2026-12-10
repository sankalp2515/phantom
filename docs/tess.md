# Phantom for TESS: six open planet candidates with a known eclipsing binary in the same pixel

TESS is NASA's active planet-hunting survey. Its pixels are 21″ wide, five times Kepler's, so light from a faint neighbouring eclipsing binary often falls inside the target's aperture and looks like a planet's transit. TESS lists every promising signal as a TOI (TESS Object of Interest). The TESS Follow-up Observing Program (TFOP), a network of professional and amateur observers, then spends telescope time deciding which TOIs are real.

Phantom asks one question of each open TOI: **does a catalogued star within 3′ run on the same clock, at the same transit times, and is it bright enough to make this dip?** We checked all 5,219 open TOIs.

## The finding

Six open TOIs have a Gaia DR3 eclipsing binary 4–10″ away, inside the same TESS pixel. In each case:

- **The periods agree** within 0.4σ, and for four of the six within 0.05σ, using each catalogue's own stated errors.
- **The eclipses land on the transits.** Gaia's eclipse times, carried forward 460–1,580 orbits to the TESS epoch, fall within 0.1–1.4 h of the TESS transit time (6 h for TOI-5008.01, whose timing error is ±14 h).
- **The binary is deep enough.** Mixed with the brighter target's light, it would need the eclipse depth in the "Needs" column below. Gaia measures eclipses at least that deep, within the 1.5× allowance for Gaia's different filter (TOI-5008.01 needs 19%; Gaia measures 17%).

| TOI | Target (TIC, T mag) | Gaia DR3 eclipsing binary | Separation | Period | Transit-time offset | Needs | Gaia eclipse | Next transit (BJD) |
|---|---|---|---|---|---|---|---|---|
| 3063.01 | 463103749, 12.6 | 5258610764422238208 | 4.5″ | half the binary's (equal eclipses) | 0.12 h (0.25σ) | 24% | 26% | 2461386.160 |
| 3143.01 | 384244834, 12.1 | 5853391820057551616 | 10.4″ | same | 0.07 h (0.30σ) | 15% | 19% | 2461388.195 |
| 3258.01 | 369789627, 12.7 | 5190786869949701248 | 5.5″ | same | 0.15 h (0.57σ) | 29% | 27% | 2461386.241 |
| 4870.01 | 446135868, 13.4 | 5409588485596696832 | 5.7″ | same | 0.46 h (0.64σ) | 5% | 9% | 2461385.362 |
| 4876.01 | 458300989, 12.5 | 5352014650847002368 | 6.6″ | same | 1.4 h (0.78σ) | 7% | 11% | 2461388.851 |
| 5008.01 | 150531994, 13.0 | 5958084289208324992 | 6.0″ | same | 6.1 h (0.43σ) | 19% | 17% | 2461387.929 |

When we checked, all six were open "PC" (planet candidate) on ExoFOP, with records last updated between Aug 2024 and Jun 2026. Four have no follow-up light curves recorded, and no ExoFOP comment names a Gaia eclipsing binary. One independent hint: for TOI-4870.01, the TESS pipeline noted a "possible offset on nearby TIC 446135867 (Tmag~15.7)". That is a star of the same brightness as Phantom's binary (estimated T ≈ 15.6), 5.7″ away.

**A seventh, on the target itself.** TOI-3142.01 (TIC 387791274, PC) sits on Gaia DR3 5854299913520272000, an eclipsing binary at 0.0″. The binary's period is exactly twice the TOI's, and its eclipse times match to 0.05 h. TESS sees both of its equal eclipses and reads them as one transit every half orbit, the usual way an eclipsing binary passes for a planet.

**What we claim:** for each of these six, a known eclipsing binary in the same pixel explains the dip on period, timing and depth, so it should be checked before any telescope time goes to the planet hypothesis.

**What we do not claim:** that any of them is a false positive. Only a pixel-level or ground-based check can settle that. The "next check" in each report says what to look at and when.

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

A Gaia binary counts as a suspect only when the TOI period equals the binary's, or half of it when the two eclipses look alike, because a binary in the aperture shows every eclipse. Other ratios need a period alias in one of the catalogues, so they are reported as leads.

A neighbouring TOI with the same clock is **not** counted as contamination. When two TOIs share a signal, TFOPWG usually keeps one open and retires the other, often by convention (the brighter star's entry is kept), so the catalogue does not say which star hosts the eclipse. Phantom reports these as "same signal as another TOI", unless the target physically cannot host the eclipse.

## Evaluation (`python -m phantom.tess_eval`, results in `eval/tess.json`)

| Check | Result |
|---|---|
| Open TOIs vetted | 5,219 (in 7.5 s) |
| Contamination suspected | **6**, all by a Gaia eclipsing binary in the same pixel |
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

ExoFOP-TESS TOI table (downloaded 2026-12-10). Gaia DR3 `vari_eclipsing_binary` (Mowlavi et al. 2023) joined to `gaia_source`, via the ESA Gaia archive. Checksums are in `data/PROVENANCE.md`.
