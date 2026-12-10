# Phantom evidence report: KIC 5689121

**Verdict: no known conflict detected.** No signal on any star that can reach this one matches its period and epoch.

## What was asked
- Period 13.769448 d; epoch 797.245431 BKJD; depth 2348.0 ppm
- Target at RA 285.907827, Dec 40.941988, Kp 16.332 (not in the vetting graph; placed from catalogued neighbours)

## Suspected source
None named.

## Coverage
| Season | Position | Module/output | Row, col |
|---|---|---|---|
| 0 | estimated (11 neighbours) | 11/2 | 338, 259 |
| 1 | estimated (11 neighbours) | 23/2 | 338, 263 |
| 2 | estimated (11 neighbours) | 15/2 | 341, 262 |
| 3 | estimated (11 neighbours) | 3/2 | 340, 258 |

- sky: every catalogued star whose light-spread radius reaches the target
- optics: stars at the target's position mirrored through the field centre (100" tolerance)
- detector: stars within 5 columns on the same module in each season with a position

## Same-period signals checked and ruled out
2 catalogued signal(s) on other stars within 10 sigma of this period (1:1 only) were not named, for these reasons:
- 005689351-01 on KIC 5689351, 263" away: period differs by 5.8 sigma (DR25 limit 5)
- KOI-505.01 on KIC 5689351, 263" away: period differs by 5.9 sigma (DR25 limit 5)

## Uncertainty
- Detector positions for 4 season(s) are estimated from catalogued neighbours, not measured. In leave-one-out tests 98% of estimates land within 2 pixels; 1.6% land on the wrong readout output near CCD edges.
- Phantom can only name stars with a catalogued signal. A quiet neighbour that is an unrecorded eclipsing binary is invisible to it; pixel-level analysis is needed for that.
- This is a screen with DR25's published tolerances, not a light-curve fit or a NASA disposition.

## Next check before committing follow-up time
1. No catalogued star with a route to this one shares the period and epoch. The remaining risk is a neighbour with no catalogued signal: check the target pixel files (centroid or difference image) for light from neighbours within the aperture.
2. Detector positions were estimated; if the star lies near a CCD edge, confirm its module and output from the pixel files before relying on the detector-route result.
3. Then a statistical false-positive assessment; ask for telescope time only after both.

## Provenance
- Graph: `phantom.rl` sha256 adc004b8f5e8b31d..., 19,803 stars, 48,790 signals
- Catalogues: Kepler DR25 TCEs, KOIs and eclipsing binaries via EphemMatch @ 9178ff3 (MIT); NASA Exoplanet Archive snapshots. Checksums: data/PROVENANCE.md
- Method: DR25 ephemeris matching (Coughlin et al. 2014; Thompson et al. 2018, A.6): period and epoch within 5 sigma, up to 50:1 harmonics, +/-5 detector columns, brightness-scaled light-spread radius
- Software: phantom 0.1.0 (source checkout), relate-db 1.6.0, code 6ff772d2776b + uncommitted changes in phantom/
- Reproduce: `phantom report --kic 5689121 --period 13.769448 --epoch-bjd 2455630.245431 --depth 2348.0 --ra 285.907827 --dec 40.941988 --kepmag 16.332`
