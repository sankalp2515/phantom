# Phantom evidence report: KOI-72.01

**Verdict: known signal.** No contaminating source found; KIC 11904151 already lists 011904151-02 at this period.

## What was asked
- Period 0.83749133 d; epoch 131.574756 BKJD; depth 192.0 ppm
- Target at RA 285.67938, Dec 50.241299, Kp 10.961 (in the vetting graph)

## Suspected source
None named.

## Coverage
| Season | Position | Module/output | Row, col |
|---|---|---|---|
| 0 | measured | 23/4 | 251, 656 |
| 1 | measured | 15/4 | 247, 655 |
| 2 | measured | 3/4 | 245, 659 |
| 3 | measured | 11/4 | 250, 659 |

- sky: every catalogued star whose light-spread radius reaches the target
- optics: stars at the target's position mirrored through the field centre (100" tolerance)
- detector: stars within 5 columns on the same module in each season with a position

## Same-period signals checked and ruled out
No other catalogued signal lies within 10 sigma of this period (1:1 only).

## Uncertainty
- Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded eclipsing binary is invisible to it; pixel-level analysis is needed for that.
- This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.

## Next check before committing follow-up time
1. This period is already catalogued on the same star. Compare your fit with that catalogue entry before treating it as new.

## Provenance
- Graph: `phantom.rl` sha256 adc004b8f5e8b31d..., 19,803 stars, 48,790 signals
- Catalogues: Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ 9178ff3 (MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md
- Method: DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled light-spread radius
- Software: phantom 0.1.0 (source checkout), relate-db 1.6.0, code 6ff772d2776b + uncommitted changes in phantom/
- Reproduce: `phantom report --signal KOI-72.01`
