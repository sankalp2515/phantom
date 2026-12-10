# Phantom evidence report: 002711606-01

**Verdict: contamination suspected.** Matches KEB-003339563-pri on KIC 3339563 (1:1 period, 3.315 / 0.277 sigma) through Col-Anomaly, 1990" away.

## What was asked
- Period 0.84120323 d; epoch 131.53923 BKJD; depth 18.8 ppm
- Target at RA 291.126855, Dec 37.97839, Kp 13.765 (in the vetting graph)

## Suspected source
- Suspected source: **KIC 3339563** (KEB-003339563-pri, KEB, Kp 14.18), 1990" away at position angle 327 deg
- Route: charge bleeding along a shared detector column (Col-Anomaly)
- Timing: period 1:1, 3.315 sigma; epoch 0.277 sigma; its signal is 11989.4x deeper
  - season 0: 0 column(s), 501 row(s) apart
  - season 1: 0 column(s), 501 row(s) apart
  - season 2: 0 column(s), 501 row(s) apart
  - season 3: 0 column(s), 500 row(s) apart

## Coverage
| Season | Position | Module/output | Row, col |
|---|---|---|---|
| 0 | measured | 2/1 | 1044, 757 |
| 1 | measured | 16/1 | 1038, 757 |
| 2 | measured | 24/1 | 1038, 752 |
| 3 | measured | 10/1 | 1042, 752 |

- sky: every catalogued star whose light-spread radius reaches the target
- optics: stars at the target's position mirrored through the field centre (100" tolerance)
- detector: stars within 5 columns on the same module in each season with a position

## Same-period signals checked and ruled out
4 catalogued signal(s) on other stars within 10 sigma of this period (1:1 only) were not named, for these reasons:
- KEB-008211824-sec on KIC 8211824, 33800" away: period differs by 9.0 sigma (DR25 limit 5)
- KOI-3881.01 on KIC 8211824, 33800" away: period differs by 9.5 sigma (DR25 limit 5)
- KEB-008211824-pri on KIC 8211824, 33800" away: period differs by 9.0 sigma (DR25 limit 5)
- KEB-003339563-sec on KIC 3339563, 1990" away: transit times differ by 31.9 sigma (DR25 limit 5)

## Uncertainty
- Timing residuals for the suspected source: period 3.315 sigma, epoch 0.277 sigma (DR25 limit 5 each).
- Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded eclipsing binary is invisible to it; pixel-level analysis is needed for that.
- This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.

## Next check before committing follow-up time
1. KIC 3339563 is 1990" away, outside the target's aperture, so a centroid shift will not point at it. Look instead in the target pixel files for the dip lying along the shared detector column (seasons 0, 1, 2, 3) rather than centred on the target.
2. Fold KIC 3339563's light curve on the candidate's period and epoch and compare eclipse shape and duration with the candidate's dip.
3. The stars share a column in every season with a position, so a season-by-season depth comparison cannot separate the two explanations here.

## Provenance
- Graph: `phantom.rl` sha256 adc004b8f5e8b31d..., 19,803 stars, 48,790 signals
- Catalogues: Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ 9178ff3 (MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md
- Method: DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled light-spread radius
- Software: phantom 0.1.0 (source checkout), relate-db 1.6.0, code 6ff772d2776b + uncommitted changes in phantom/
- Reproduce: `phantom report --signal 002711606-01`
