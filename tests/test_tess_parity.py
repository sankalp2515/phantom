"""The browser's TESS engine (web/tess.js on Relate WASM, under Node) gives the CLI's answers, word for word.

Every TOI with a non-trivial verdict, the pinned cases and a seeded random sample of the rest are vetted by both
engines; verdict, explanation, next check and the full match list must agree.
"""
import json
import os
import random
import shutil
import subprocess

import pytest

from phantom import tess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "tess.rl")
WASM = os.path.join(ROOT, "web", "node_modules", "@relate", "relate-wasm")

pytestmark = pytest.mark.skipif(not (os.path.exists(DB) and os.path.isdir(WASM) and shutil.which("node")),
                                reason="needs tess.rl, node and `npm --prefix web ci`")

PINNED = ["TOI-3063.01", "TOI-3143.01", "TOI-3258.01", "TOI-4870.01", "TOI-4876.01", "TOI-5008.01",
          "TOI-3142.01", "TOI-3064.01", "TOI-3698.01", "TOI-1832.01", "TOI-700.01"]
FIELDS = ["signal", "star", "src", "sep", "ratio", "psig", "tsig", "resid_h", "terr_h", "cycles", "same_star",
          "needed_depth", "plausible"]


def _cases(con):
    ids = [r["id"] for r in con.execute("MATCH (s:Signal {src: 'TOI'}) RETURN s.id AS id ORDER BY id").fetchall()]
    rng = random.Random(20261211)
    sample = rng.sample(ids, 400)
    interesting = []
    for tid in ids:   # every TOI whose answer is not the default
        if tess.vet_toi(con, tid)["verdict"] != "no known conflict detected":
            interesting.append(tid)
    cases = [{"toi": t} for t in dict.fromkeys(PINNED + interesting + sample)]
    # position mode: no TOI id, with and without an epoch, plus a bad input
    cases += [
        {"ra": 99.2, "dec": -58.0, "period": 3.1, "epoch": 2459000.5, "depth": 0.004, "tmag": 11.2},
        {"ra": 99.2, "dec": -58.0, "period": 3.1, "epoch": None, "depth": 0.004, "tmag": 11.2},
        {"toi": "TOI-999999.01"},
    ]
    return cases


def _py(con, c):
    try:
        if "toi" in c:
            return tess.vet_toi(con, c["toi"])
        return tess.vet(con, c["period"], c["epoch"], c["depth"], c["ra"], c["dec"], c["tmag"])
    except (KeyError, ValueError) as e:
        return {"error": str(e)}


def test_browser_engine_matches_cli(tmp_path):
    con = tess.connect(DB)
    cases = _cases(con)
    path = tmp_path / "cases.json"
    path.write_text(json.dumps(cases))
    out = subprocess.run(["node", os.path.join(ROOT, "web", "tess-parity.mjs"), str(path)], capture_output=True,
                         text=True, check=True, timeout=900)
    web = json.loads(out.stdout)
    assert len(web["results"]) == len(cases)
    checked = 0
    for c, w in zip(cases, web["results"]):
        py = _py(con, c)
        if "error" in py:
            assert "error" in w and py["error"].strip("'") in w["error"], (c, py, w)
            continue
        assert (py["verdict"], py["why"], py["next_check"]) == (w["verdict"], w["why"], w["next_check"]), c
        assert [{k: m[k] for k in FIELDS} for m in py["matches"]] == [{k: m[k] for k in FIELDS} for m in w["matches"]], c
        checked += 1
    assert checked >= 400
    print(f"\n{checked} TESS cases identical; WASM load {web['load_ms']} ms, vetting {web['vet_ms']} ms")
