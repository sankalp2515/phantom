"""Regression: a period that matches a signal already catalogued on the same star is "known signal" only when the
transit time matches too. A shifted epoch is a different event; a missing epoch is a lead, not a verdict.
CLI, MCP and the browser engine (Relate WASM) must agree. Run: pytest -q tests/test_known_signal.py"""
import json
import os
import shutil
import subprocess
import sys

import pytest
import relate

from phantom.vet import vet, vet_signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "phantom.rl")
BKJD_TO_INTERNAL = -67.0

KIC, PERIOD, DEPTH_PPM = 11904151, 0.83749133, 192          # Kepler-10 b (KOI-72.01)
CASES = {
    "matching": (131.574756, "known signal"),
    "shifted": (131.993501665, "no known conflict detected"),  # half a period later
    "missing": (None, "insufficient evidence"),
}


@pytest.fixture(scope="module")
def con():
    c = relate.connect(DB, read_only=True)
    yield c
    c.close()


def _internal(epoch):
    return None if epoch is None else epoch + BKJD_TO_INTERNAL


@pytest.mark.parametrize("name", CASES)
def test_library(con, name):
    epoch, expected = CASES[name]
    r = vet(con, KIC, PERIOD, _internal(epoch), DEPTH_PPM / 1e6)
    assert r["verdict"] == expected
    if name == "shifted":
        assert "KOI-72.01" in r["why"] and "not that event" in r["why"]
    if name == "missing":
        assert "KOI-72.01" in r["why"] and "epoch is needed" in r["why"]


@pytest.mark.parametrize("name", CASES)
def test_cli(name):
    epoch, expected = CASES[name]
    args = [sys.executable, "-m", "phantom", "vet", "--kic", str(KIC), "--period", str(PERIOD), "--depth", str(DEPTH_PPM)]
    if epoch is not None:
        args += ["--epoch", str(epoch)]
    out = subprocess.run(args, cwd=ROOT, env={**os.environ, "PHANTOM_DB": DB}, capture_output=True, text=True,
                         check=True, timeout=300).stdout
    assert f"VERDICT: {expected.upper()}" in out


@pytest.mark.parametrize("name", CASES)
def test_mcp(name):
    pytest.importorskip("mcp")
    from phantom import mcp_server
    epoch, expected = CASES[name]
    assert mcp_server.vet_candidate(period_days=PERIOD, kic=KIC, epoch_bkjd=epoch, depth_ppm=DEPTH_PPM)["verdict"] == expected


def test_explicit_signal_ids_and_headline_cases_unchanged(con):
    assert vet_signal(con, "KOI-72.01")["verdict"] == "known signal"   # its own TCE has the same period and epoch
    k = vet_signal(con, "KOI-3132.01")
    assert k["verdict"] == "contamination suspected" and k["suspects"][0]["kic"] == 9541127
    c = vet_signal(con, "002711606-01")
    assert c["verdict"] == "contamination suspected" and c["suspects"][0]["kic"] == 3339563


@pytest.mark.skipif(shutil.which("node") is None or not os.path.isdir(os.path.join(ROOT, "web", "node_modules")),
                    reason="needs node and `npm ci` in web/")
def test_browser_engine_agrees(con, tmp_path):
    cases = [{"kic": KIC, "period": PERIOD, "epoch": _internal(e), "depth": DEPTH_PPM / 1e6} for e, _ in CASES.values()]
    path = tmp_path / "cases.json"
    path.write_text(json.dumps(cases))
    out = subprocess.run(["node", os.path.join(ROOT, "web", "parity.mjs"), str(path)], capture_output=True,
                         text=True, check=True, timeout=600)
    web = json.loads(out.stdout)["results"]
    for case, w in zip(cases, web):
        py = vet(con, case["kic"], case["period"], case["epoch"], case["depth"])
        assert w["verdict"] == py["verdict"]
        assert w["why"] == py["why"]
