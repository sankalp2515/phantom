"""Physical constants and tolerances from Kepler DR25 ephemeris matching.

Source: Coughlin et al. 2014 (AJ 147, 119) and Thompson et al. 2018 (ApJS 235, 38), Appendix A.6,
as implemented in github.com/JeffLCoughlin/EphemMatch (MIT). Values are copied, not re-derived.
"""
import math

RA_CENT_DEG = 19.3777777777777 * 15.0  # centre of the Kepler field, degrees
DEC_CENT = 44.5
PF1, PF2 = 1.08228446e-05, 1.37838040  # period-error fit: sigma_P = PF1 * P^PF2
TF1, TF2 = 0.00969916, 0.36253537      # epoch-error fit:  sigma_T = TF1 * P^TF2
P_SIGMA = 5.0        # period must match within 5 sigma
T_SIGMA = 5.0        # epoch must match within 5 sigma
MAX_RATIO = 50.5     # at most a 50:1 period ratio
REFL_TOL = 100.0     # arcsec: midpoint of a mirrored pair must sit this close to the field centre
COL_TOL = 5          # columns: column-anomaly / cross-talk reach
ROW_TOL = 5          # rows: cross-talk reach
NO_EPOCH_MATCH = {"GEB-RR-Lyr-pri"}  # RR Lyrae epoch is distorted by the pipeline; period only


def prf_reach(kepmag: float) -> float:
    """Arcseconds within which a star of this Kepler magnitude can leak light onto a neighbour."""
    if kepmag <= 0:
        return 55.0
    return 55.0 * math.sqrt(10 ** (-0.4 * kepmag + 6.0) + 1.0)


def sky_sep(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    """Great-circle separation in arcseconds; inputs in degrees."""
    r1, d1, r2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    c = math.sin(d1) * math.sin(d2) + math.cos(d1) * math.cos(d2) * math.cos(r1 - r2)
    return math.degrees(math.acos(max(-1.0, min(1.0, c)))) * 3600.0
