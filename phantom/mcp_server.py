"""Phantom as a read-only MCP server, so a discovery agent can vet a candidate before it reports one.

  phantom-mcp                      # stdio, opens phantom.rl read-only
  PHANTOM_DB=path/to/phantom.rl phantom-mcp

Tools return the same rows as the CLI (`phantom vet --json`). The graph is opened read-only:
no tool can change it. For free-form Cypher over the same file, use Relate's own server:
  relate serve --mcp stdio --database phantom.rl --read-only
"""
from __future__ import annotations

import os
from types import SimpleNamespace

import relate
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

from . import report, tess
from .cli import BJD_TO_INTERNAL, BKJD_TO_INTERNAL, DEFAULT_DB, _inputs
from .family import detector_path, family
from .vet import vet, vet_signal

mcp = FastMCP("phantom", instructions=(
    "Phantom checks whether a Kepler transit-like signal could be light from a different star reaching the "
    "target through the sky, the optics or the detector. Call vet_candidate before reporting any new Kepler "
    "planet candidate. Verdicts are: known signal, contamination suspected, conflicting evidence, insufficient "
    "evidence, no known conflict detected. Phantom never confirms a planet. For TESS candidates, call vet_toi: it checks nearby "
    "TOIs and Gaia DR3 eclipsing binaries for the same period and transit time. Call evidence_report when a person will review the result before follow-up."))

_con = None
READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)


def con():
    global _con
    if _con is None:
        _con = relate.connect(os.environ.get("PHANTOM_DB", DEFAULT_DB), read_only=True)
    return _con


def _slim(r: dict, n: int = 5) -> dict:
    r = dict(r)
    r["suspects"] = r["suspects"][:n]
    return r


@mcp.tool(annotations=READ_ONLY)
def vet_candidate(period_days: float, kic: int | None = None, epoch_bkjd: float | None = None,
                  epoch_bjd: float | None = None, depth_ppm: float | None = None,
                  ra_deg: float | None = None, dec_deg: float | None = None, kepmag: float | None = None) -> dict:
    """Is this Kepler signal really from this star? Give the KIC (or RA/Dec/Kp for stars that were not
    Kepler targets), the period, and ideally the transit epoch (BKJD = BJD-2454833) and depth in ppm.
    Returns a verdict, a one-sentence reason, and ranked suspected source stars with the physical route."""
    epoch = (epoch_bkjd + BKJD_TO_INTERNAL if epoch_bkjd is not None
             else epoch_bjd + BJD_TO_INTERNAL if epoch_bjd is not None else None)
    depth = depth_ppm / 1e6 if depth_ppm is not None else None
    return _slim(vet(con(), kic, period_days, epoch, depth, ra=ra_deg, dec=dec_deg, kepmag=kepmag))


@mcp.tool(annotations=READ_ONLY)
def vet_known_signal(signal_id: str) -> dict:
    """Vet a catalogued Kepler signal by id, e.g. 'KOI-3132.01' or a DR25 TCE id like '009541295-01'."""
    return _slim(vet_signal(con(), signal_id))


@mcp.tool(annotations=READ_ONLY)
def explain_route(kic: int, source_kic: int) -> list:
    """The detector walk between a target star and a suspected source, per observing season:
    columns stepped along, rows, and readout outputs. Empty if they never share a detector column."""
    return detector_path(con(), kic, source_kic)


@mcp.tool(annotations=READ_ONLY)
def find_family(source_kic: int, limit: int = 50) -> dict:
    """Every catalogued signal on other stars that this star's own signals could be producing."""
    if not 1 <= limit <= 200:
        raise ValueError("limit must be between 1 and 200")
    f = family(con(), source_kic)
    f["total_echoes"] = len(f["echoes"])
    f["echoes"] = f["echoes"][:limit]
    return f


@mcp.tool(annotations=READ_ONLY)
def evidence_report(signal_id: str | None = None, period_days: float | None = None, kic: int | None = None,
                    epoch_bkjd: float | None = None, epoch_bjd: float | None = None, depth_ppm: float | None = None,
                    ra_deg: float | None = None, dec_deg: float | None = None, kepmag: float | None = None) -> dict:
    """The vetting result as a reproducible evidence report for the person who reviews the candidate: verdict,
    suspected source and route, per-season detector coverage (measured or estimated), same-period signals
    that were checked and ruled out (and why), uncertainty, the next check before follow-up, and provenance
    (graph checksum, catalogue and code versions). Give signal_id for a catalogued signal, or the same inputs
    as vet_candidate. Returns {"report": structured fields, "markdown": shareable text}."""
    if signal_id:
        res = vet_signal(con(), signal_id)
    else:
        if period_days is None:
            raise ValueError("give signal_id, or period_days with kic (or ra_deg/dec_deg/kepmag)")
        epoch = (epoch_bkjd + BKJD_TO_INTERNAL if epoch_bkjd is not None
                 else epoch_bjd + BJD_TO_INTERNAL if epoch_bjd is not None else None)
        depth = depth_ppm / 1e6 if depth_ppm is not None else None
        res = vet(con(), kic, period_days, epoch, depth, ra=ra_deg, dec=dec_deg, kepmag=kepmag)
    args = SimpleNamespace(signal=signal_id, kic=kic, period=period_days, epoch=epoch_bkjd, epoch_bjd=epoch_bjd,
                           depth=depth_ppm, ra=ra_deg, dec=dec_deg, kepmag=kepmag, json=False)
    rep = report.build(con(), res, _inputs(args, None), os.environ.get("PHANTOM_DB", DEFAULT_DB))
    return {"report": rep, "markdown": report.markdown(rep)}


_tcon = None


def tcon():
    global _tcon
    if _tcon is None:
        _tcon = tess.connect()
    return _tcon


@mcp.tool(annotations=READ_ONLY)
def vet_toi(toi: str | None = None, period_days: float | None = None, epoch_bjd: float | None = None,
            depth_ppm: float | None = None, ra_deg: float | None = None, dec_deg: float | None = None,
            tmag: float | None = None) -> dict:
    """Is this TESS signal really from its star? Give a TOI id (e.g. '3063.01'), or a position (ra_deg, dec_deg),
    period and ideally the transit epoch (full BJD), depth (ppm) and TESS magnitude. Checks every TOI and Gaia DR3
    eclipsing binary within 3 arcmin for the same period and transit time, and whether it is bright enough to make
    the dip. Returns a verdict, the reason, the next check and every same-clock match."""
    if toi:
        r = tess.vet_toi(tcon(), toi)
    else:
        if period_days is None or ra_deg is None or dec_deg is None:
            raise ValueError("give toi, or period_days with ra_deg and dec_deg")
        r = tess.vet(tcon(), period_days, epoch_bjd, depth_ppm / 1e6 if depth_ppm else None, ra_deg, dec_deg, tmag)
    r["matches"] = r["matches"][:8]
    return r


def main():
    mcp.run()


if __name__ == "__main__":
    main()
