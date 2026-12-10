# Phantom evidence report: RA 10.0, Dec -30.0

**Verdict: insufficient evidence.** No detector positions are available for this target. The catalogue screen cannot rule out detector-mediated contamination.

## What was asked
- Period 7.0 d; epoch not given; depth not given
- Target at RA 10.0, Dec -30.0, Kp 0.0 (not in the vetting graph, and no catalogued neighbours to place it on the detector)

## Suspected source
None named.

## Coverage
| Season | Position | Module/output | Row, col |
|---|---|---|---|
| 0 | none | - | - |
| 1 | none | - | - |
| 2 | none | - | - |
| 3 | none | - | - |

- sky: every catalogued star whose light-spread radius reaches the target
- optics: stars at the target's position mirrored through the field centre (100" tolerance)
- detector: not tested (no position in any season)

## Same-period signals checked and ruled out
No other catalogued signal lies within 10 sigma of this period (1:1 only).

## Uncertainty
- No season has a detector position, so no detector route (column bleed, cross-talk) was tested.
- No transit epoch was given, so only the period was compared. Timing was not tested.
- Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded eclipsing binary is invisible to it; pixel-level analysis is needed for that.
- This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.

## Next check before committing follow-up time
1. Phantom has no Kepler detector position for this star, so detector routes were not tested (sky and optics routes were). Confirm the star was on Kepler's silicon (coordinates, Kepler field). For a TESS target, Phantom does not apply: use pixel-level source localisation and a nearby-star check instead.

## Provenance
- Graph: `phantom.rl` sha256 adc004b8f5e8b31d..., 19,803 stars, 48,790 signals
- Catalogues: Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ 9178ff3 (MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md
- Method: DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled light-spread radius
- Software: phantom 0.1.0 (source checkout), relate-db 1.6.0, code 6ff772d2776b + uncommitted changes in phantom/
- Reproduce: `phantom report --period 7.0 --ra 10.0 --dec -30.0`
