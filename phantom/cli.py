"""phantom: is this Kepler dip really from your star?

  phantom vet --kic 9541295 --period 0.53665 --epoch 131.711 --depth 42
  phantom vet --signal KOI-3132.01
  phantom report --signal KOI-3132.01 --out koi3132-report.md
  phantom family --kic 7198959
  phantom path --kic 2711606 --source 3339563
  phantom tess --toi 3063.01          # TESS: is this TOI really from its star? (tess.rl)
  phantom tess --ra 99.2 --dec -58.0 --period 3.1 --epoch-bjd 2459000.5 --depth 4000 --tmag 11.2
  phantom build | eval | independent | tess-build

Epochs are BKJD (BJD - 2454833, the Kepler convention) unless --epoch-bjd is used. Depths are in ppm.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import relate

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB = os.environ.get("PHANTOM_DB", os.path.join(HERE, "phantom.rl"))
BKJD_TO_INTERNAL = -67.0        # internal epochs are BJD - 2454900 (DR25 convention)
BJD_TO_INTERNAL = -2454900.0

ROUTE_WORDS = {
    "Direct-PRF": "its light spreads across the sky onto your star",
    "Col-Anomaly": "it shares a detector column with your star, and charge bleeds along the column",
    "Cross-Talk": "its readout electronics leak into the output that reads your star",
    "Reflection": "its light reflects through the optics onto the opposite side of the field",
}


def _con(db):
    if not os.path.exists(db):
        sys.exit(f"No graph at {db}. The graph ships in the repository: git clone https://github.com/sankalp2515/phantom, "
                 "then pip install -e . inside it (or set PHANTOM_DB to a phantom.rl file).")
    return relate.connect(db, read_only=True)


def _print_vet(r):
    print(f"\nVERDICT: {r['verdict'].upper()}")
    print(f"  {r['why']}")
    sus = [s for s in r["suspects"] if s["direction"] in ("source", "unknown")]
    if sus:
        s = sus[0]
        print(f"\n  Suspected source: KIC {s['kic']} ({s['signal']}, Kp {s['kepmag']:.2f}), {s['sep']:.0f}\" away")
        print(f"  Route: {s['mechanism']}: {ROUTE_WORDS.get(s['mechanism'], '')}")
        for rt in s["routes"]:
            if rt["via"] == "column":
                print(f"    season {rt['season']}: {abs(rt['dcol'])} column(s) apart, {abs(rt['drow'])} rows apart"
                      + (", different readout output" if rt["xout"] else ""))
        print(f"  Match: period {s['ratio']} ({s['psig']} sigma), epoch {s['tsig']} sigma")
    if len(r["suspects"]) > 1:
        print(f"\n  All matches ({len(r['suspects'])}):")
        for s in r["suspects"][:10]:
            flag = "" if s["plausible"] else "  [physically unlikely]"
            print(f"    {s['signal']:22s} KIC {s['kic']:<9d} {s['mechanism']:12s} {s['sep']:8.0f}\"  {s['direction']}{flag}")
    print()


def _print_tess(r):
    head = r.get("toi") or f"RA {r['ra']:.5f}, Dec {r['dec']:.5f}"
    extra = f" (TFOPWG: {r['disposition'] or 'none'})" if r.get("toi") else ""
    print(f"\n{head}{extra}\nVERDICT: {r['verdict'].upper()}\n  {r['why']}")
    if r.get("next_check"):
        print(f"\n  Next check: {r['next_check']}")
    if r.get("next_transits_bjd"):
        print("  Next transits (BJD): " + ", ".join(f"{t:.4f}" for t in r["next_transits_bjd"]))
    if r["matches"]:
        print(f"\n  Same-clock signals within {r['checked']['radius_arcsec']:.0f}\" ({len(r['matches'])}):")
        for m in r["matches"][:10]:
            t = "" if m["tsig"] is None else f", time {m['resid_h']} h ({m['tsig']} sigma)"
            flag = "" if m["plausible"] else "  [cannot make this dip]"
            print(f"    {m['signal']:30s} {m['sep']:6.1f}\"  mag {m['mag']}  period x{m['ratio']} ({m['psig']} sigma){t}{flag}")
    print()


def _run_vet(con, a, ap):
    from .vet import vet, vet_signal
    if a.signal:
        return vet_signal(con, a.signal)
    if (a.kic is None and a.ra is None) or a.period is None:
        ap.error(f"{a.cmd} needs --signal, or --period with --kic (or --ra/--dec/--kepmag)")
    epoch = (a.epoch + BKJD_TO_INTERNAL if a.epoch is not None
             else a.epoch_bjd + BJD_TO_INTERNAL if a.epoch_bjd is not None else None)
    depth = a.depth / 1e6 if a.depth is not None else None
    return vet(con, a.kic, a.period, epoch, depth, ra=a.ra, dec=a.dec, kepmag=a.kepmag)


def _inputs(a, argv):
    """What the user typed, with units, plus a command that regenerates the same report."""
    keys = ("signal", "kic", "period", "epoch", "epoch_bjd", "depth", "ra", "dec", "kepmag")
    given = {k: getattr(a, k) for k in keys if getattr(a, k) is not None}
    args = " ".join(f"--{k.replace('_', '-')} {v}" for k, v in given.items())
    units = {"period": "days", "epoch": "BKJD", "epoch_bjd": "BJD", "depth": "ppm", "ra": "deg", "dec": "deg"}
    return {**given, "units": {k: u for k, u in units.items() if k in given},
            "command": f"phantom report {args}" + (" --json" if a.json else "")}


def main(argv=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser(prog="phantom", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", default=DEFAULT_DB)
    sub = ap.add_subparsers(dest="cmd", required=True)

    v = sub.add_parser("vet", help="vet a signal: is the dip from this star or another one?")
    rp = sub.add_parser("report", help="the vetting result as a reproducible evidence report (Markdown or JSON)")
    for x in (v, rp):
        x.add_argument("--signal", help="an existing signal id, e.g. KOI-3132.01 or 009541295-01")
        x.add_argument("--kic", type=int)
        x.add_argument("--period", type=float, help="days")
        x.add_argument("--epoch", type=float, help="transit time, BKJD")
        x.add_argument("--epoch-bjd", type=float, help="transit time, full BJD")
        x.add_argument("--depth", type=float, help="ppm")
        x.add_argument("--ra", type=float, help="degrees (only for stars that were not Kepler targets)")
        x.add_argument("--dec", type=float, help="degrees")
        x.add_argument("--kepmag", type=float, help="Kepler magnitude")
        x.add_argument("--json", action="store_true")
    rp.add_argument("--out", help="write the report to this file instead of stdout")

    f = sub.add_parser("family", help="every echo one star may be producing")
    f.add_argument("--kic", type=int, required=True)
    f.add_argument("--json", action="store_true")

    p = sub.add_parser("path", help="the detector walk between two stars, per season")
    p.add_argument("--kic", type=int, required=True)
    p.add_argument("--source", type=int, required=True)

    ts = sub.add_parser("tess", help="TESS: vet a TOI (or any position) against nearby TOIs and Gaia eclipsing binaries")
    ts.add_argument("--toi", help="a TOI id, e.g. 3063.01")
    ts.add_argument("--ra", type=float, help="degrees")
    ts.add_argument("--dec", type=float, help="degrees")
    ts.add_argument("--period", type=float, help="days")
    ts.add_argument("--epoch-bjd", type=float, help="transit time, full BJD (TDB)")
    ts.add_argument("--depth", type=float, help="ppm")
    ts.add_argument("--tmag", type=float, help="TESS magnitude of the target")
    ts.add_argument("--tess-db", default=None, help="path to tess.rl")
    ts.add_argument("--json", action="store_true")
    sub.add_parser("tess-build", help="rebuild tess.rl from data/tess")

    sub.add_parser("build", help="rebuild phantom.rl from data/ephemmatch")
    sub.add_parser("eval", help="culprit recovery vs cone-search baselines")
    sub.add_parser("independent", help="check against NASA dispositions and centroid flags")
    sub.add_parser("verify", help="recheck the README's claims against your copy of the graphs (about 20 s)")
    a = ap.parse_args(argv)

    if a.cmd == "verify":
        from .verify import run as verify
        sys.exit(0 if verify(a.db) else 1)
    if a.cmd == "tess-build":
        from .tess import build as tb
        print(tb())
    elif a.cmd == "tess":
        from . import tess
        con = tess.connect(a.tess_db or tess.DEFAULT_DB)
        if a.toi:
            r = tess.vet_toi(con, a.toi)
        else:
            if a.period is None or a.ra is None or a.dec is None:
                ap.error("tess needs --toi, or --ra, --dec and --period")
            r = tess.vet(con, a.period, a.epoch_bjd, a.depth / 1e6 if a.depth else None, a.ra, a.dec, a.tmag)
        if a.json:
            print(json.dumps(r, indent=1, default=str))
        else:
            _print_tess(r)
    elif a.cmd == "build":
        from .build import build
        print(build(a.db))
    elif a.cmd == "eval":
        from .evaluate import main as ev
        ev(["--db", a.db])
    elif a.cmd == "independent":
        from .independent import main as ind
        ind(a.db)
    elif a.cmd in ("vet", "report"):
        con = _con(a.db)
        r = _run_vet(con, a, ap)
        if a.cmd == "vet":
            print(json.dumps(r, indent=1, default=str) if a.json else "", end="")
            if not a.json:
                _print_vet(r)
        else:
            from . import report
            rep = report.build(con, r, _inputs(a, argv), a.db)
            text = json.dumps(rep, indent=1, default=str) + "\n" if a.json else report.markdown(rep)
            if a.out:
                with open(a.out, "w", encoding="utf-8", newline="\n") as f:
                    f.write(text)
                print(f"{rep['verdict']}: report written to {a.out}")
            else:
                print(text, end="")
    elif a.cmd == "family":
        from .family import family
        r = family(_con(a.db), a.kic)
        if a.json:
            print(json.dumps(r, indent=1, default=str))
        else:
            from collections import Counter
            print(f"\nKIC {a.kic} (Kp {r['kepmag']:.2f}) may be producing {len(r['echoes'])} echo signal(s) "
                  f"on {r['stars']} other star(s):")
            for m, n in Counter(e["mechanism"] for e in r["echoes"]).most_common():
                print(f"  {n:4d}  {m}: {ROUTE_WORDS[m]}")
            far = sorted(r["echoes"], key=lambda e: -e["sep"])[:5]
            if far:
                print("  Farthest:", ", ".join(f"{e['echo']} ({e['sep']:.0f}\")" for e in far))
            print()
    elif a.cmd == "path":
        from .family import detector_path
        rows = detector_path(_con(a.db), a.kic, a.source)
        if not rows:
            print("No detector route within 5 columns in any season.")
        for r in rows:
            print(f"season {r['season']}: column {r['from_column']} -> {r['to_column']} ({r['hops']} step(s)); "
                  f"rows {r['target_row']} vs {r['source_row']}; outputs {r['target_output']} vs {r['source_output']}")


def run():
    try:
        main()
    except (KeyError, ValueError) as e:
        sys.exit(f"phantom: {e.args[0]}")


if __name__ == "__main__":
    run()
