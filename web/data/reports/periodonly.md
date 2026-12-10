# Phantom evidence report: KIC 9541295

**Verdict: insufficient evidence.** Period matches KEB-009541127-pri on KIC 9541127 via Direct-PRF; an epoch is needed to confirm or rule it out. (KIC 9541295 already lists KOI-3132.01 at this period.)

## What was asked
- Period 0.536650319 d; epoch not given; depth not given
- Target at RA 297.329715, Dec 46.136089, Kp 12.649 (in the vetting graph)

## Suspected source
- Period-only match: **KIC 9541127** (KEB-009541127-pri, KEB, Kp 12.56), 132" away at position angle 240 deg
- Route: light spreading across the sky (Direct-PRF)
- Timing: period 1:1, 0.192 sigma; epoch not tested
  - season 0: 0 column(s), 33 row(s) apart
  - season 1: 1 column(s), 33 row(s) apart
  - season 2: 0 column(s), 33 row(s) apart
  - season 3: 1 column(s), 33 row(s) apart

## Coverage
| Season | Position | Module/output | Row, col |
|---|---|---|---|
| 0 | measured | 15/1 | 310, 224 |
| 1 | measured | 3/1 | 310, 228 |
| 2 | measured | 11/1 | 308, 227 |
| 3 | measured | 23/1 | 306, 224 |

- sky: every catalogued star whose light-spread radius reaches the target
- optics: stars at the target's position mirrored through the field centre (100" tolerance)
- detector: stars within 5 columns on the same module in each season with a position

## Same-period signals checked and ruled out
3 catalogued signal(s) on other stars within 10 sigma of this period (1:1 only) were not named, for these reasons:
- KEB-007373555-pri on KIC 7373555, 13129" away: period differs by 5.3 sigma (DR25 limit 5)
- KEB-007373555-sec on KIC 7373555, 13129" away: period differs by 5.3 sigma (DR25 limit 5)
- 003530387-01 on KIC 3530387, 38657" away: period differs by 5.5 sigma (DR25 limit 5)

## Uncertainty
- No transit epoch was given, so only the period was compared. Timing was not tested.
- 4 other star(s) also have a plausible matching signal; the ranking prefers the deepest signal, as DR25 does, but does not exclude them.
- Timing residuals for the suspected source: period 0.192 sigma, epoch not tested (DR25 limit 5 each).
- Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded eclipsing binary is invisible to it; pixel-level analysis is needed for that.
- This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.

## Next check before committing follow-up time
1. Supply the transit epoch. The period alone matches KEB-009541127-pri on KIC 9541127 via light spreading across the sky; the epoch decides whether it is the source.

## Provenance
- Graph: `phantom.rl` sha256 adc004b8f5e8b31d..., 19,803 stars, 48,790 signals
- Catalogues: Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ 9178ff3 (MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md
- Method: DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled light-spread radius
- Software: phantom 0.1.0 (source checkout), relate-db 1.6.0, code 6ff772d2776b + uncommitted changes in phantom/
- Reproduce: `phantom report --kic 9541295 --period 0.536650319`
