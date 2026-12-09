"""phantom: is this Kepler dip really from your star?

  phantom vet --kic 9541295 --period 0.53665 --epoch 131.711 --depth 42
  phantom vet --signal KOI-3132.01
  phantom family --kic 7198959
  phantom path --kic 2711606 --source 3339563
  phantom build | eval | independent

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
        sys.exit(f"No graph at {db}. Run: python -m phantom build")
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


def main(argv=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser(prog="phantom", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", default=DEFAULT_DB)
    sub = ap.add_subparsers(dest="cmd", required=True)

    v = sub.add_parser("vet", help="vet a signal: is the dip from this star or another one?")
    v.add_argument("--signal", help="an existing signal id, e.g. KOI-3132.01 or 009541295-01")
    v.add_argument("--kic", type=int)
    v.add_argument("--period", type=float, help="days")
    v.add_argument("--epoch", type=float, help="transit time, BKJD")
    v.add_argument("--epoch-bjd", type=float, help="transit time, full BJD")
    v.add_argument("--depth", type=float, help="ppm")
    v.add_argument("--ra", type=float, help="degrees (only for stars that were not Kepler targets)")
    v.add_argument("--dec", type=float, help="degrees")
    v.add_argument("--kepmag", type=float, help="Kepler magnitude")
    v.add_argument("--json", action="store_true")

    f = sub.add_parser("family", help="every echo one star may be producing")
    f.add_argument("--kic", type=int, required=True)
    f.add_argument("--json", action="store_true")

    p = sub.add_parser("path", help="the detector walk between two stars, per season")
    p.add_argument("--kic", type=int, required=True)
    p.add_argument("--source", type=int, required=True)

    sub.add_parser("build", help="rebuild phantom.rl from data/ephemmatch")
    sub.add_parser("eval", help="culprit recovery vs cone-search baselines")
    sub.add_parser("independent", help="check against NASA dispositions and centroid flags")
    a = ap.parse_args(argv)

    if a.cmd == "build":
        from .build import build
        print(build(a.db))
    elif a.cmd == "eval":
        from .evaluate import main as ev
        ev(["--db", a.db])
    elif a.cmd == "independent":
        from .independent import main as ind
        ind(a.db)
    elif a.cmd == "vet":
        from .vet import vet, vet_signal
        con = _con(a.db)
        if a.signal:
            r = vet_signal(con, a.signal)
        else:
            if (a.kic is None and a.ra is None) or a.period is None:
                ap.error("vet needs --signal, or --period with --kic (or --ra/--dec/--kepmag)")
            epoch = (a.epoch + BKJD_TO_INTERNAL if a.epoch is not None
                     else a.epoch_bjd + BJD_TO_INTERNAL if a.epoch_bjd is not None else None)
            depth = a.depth / 1e6 if a.depth is not None else None
            r = vet(con, a.kic, a.period, epoch, depth, ra=a.ra, dec=a.dec, kepmag=a.kepmag)
        print(json.dumps(r, indent=1, default=str) if a.json else "", end="")
        if not a.json:
            _print_vet(r)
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
