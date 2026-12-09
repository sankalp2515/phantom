"""Compare Phantom's graph with global timing on identified-parent DR25 rows.

Run from the repo root after installing Phantom:
    python -m eval.compare_timing --db phantom.rl
"""

from argparse import ArgumentParser
from collections import defaultdict
import json
from pathlib import Path

import relate

from phantom.build import RAW, read_signals, read_stars
from phantom.evaluate import load_labels, timing_only
from phantom.vet import vet_signal


ROOT = Path(__file__).resolve().parents[1]


def evaluate(db, labels_path, limit=None):
    stars, aliases = read_stars(RAW)
    signals = read_signals(RAW, aliases, stars)
    signal_by_id = {signal["id"]: signal for signal in signals}
    ordered = sorted((signal for signal in signals if signal["period"] > 0), key=lambda signal: signal["period"])
    periods = [signal["period"] for signal in ordered]
    labels = [label for label in load_labels(labels_path) if label["flag"] == 0]
    covered = [label for label in labels if label["child"] in signal_by_id]
    results = defaultdict(lambda: defaultdict(lambda: {"n": 0, "hit1": 0, "hit5": 0, "candidates": 0}))

    connection = relate.connect(str(db), read_only=True)
    try:
        for label in covered[:limit]:
            child = signal_by_id[label["child"]]
            unfiltered = timing_only(ordered, periods, child)
            graph = vet_signal(connection, label["child"])
            ranked_sources = list(dict.fromkeys(suspect["kic"] for suspect in graph["suspects"]))
            expected = label["source_kic"]
            for arm, ranking in (("global timing", unfiltered), ("Phantom", ranked_sources)):
                for scope in ("all", label["mechanism"]):
                    counters = results[arm][scope]
                    counters["n"] += 1
                    counters["hit1"] += ranking[:1] == [expected]
                    counters["hit5"] += expected in ranking[:5]
                    counters["candidates"] += len(ranking)
    finally:
        connection.close()

    for groups in results.values():
        for counters in groups.values():
            counters["mean_candidate_stars"] = round(counters.pop("candidates") / counters["n"], 2)
    return {
        "scope": "Retrospective method agreement. Published DR25 attribution flag 0.",
        "published_known_parent_rows": len(labels),
        "rows_with_input_signal": len(covered),
        "results": results,
    }


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ROOT / "phantom.rl")
    parser.add_argument("--labels", type=Path, default=ROOT / "data" / "eval" / "Results-Final.txt")
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    print(json.dumps(evaluate(args.db, args.labels, args.limit), indent=2, sort_keys=True))
