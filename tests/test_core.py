"""Core behaviour on the committed graph (phantom.rl). Run: pytest -q"""
import json
import os
import shutil
import subprocess

import pytest
import relate

from phantom.family import detector_path, family
from phantom.locate import leave_one_out
from phantom.vet import vet, vet_signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "phantom.rl")


@pytest.fixture(scope="module")
def con():
    c = relate.connect(DB, read_only=True)
    yield c
    c.close()


def test_column_anomaly_source_1990_arcsec_away(con):
    """DR25: 002711606-01 is an echo of the eclipsing binary KIC 3339563 along a shared CCD column."""
    r = vet_signal(con, "002711606-01")
    assert r["verdict"] == "contamination suspected"
    top = r["suspects"][0]
    assert top["kic"] == 3339563 and top["mechanism"] == "Col-Anomaly"
    assert top["sep"] > 1900          # far outside any sky cone
    seasons = {p["season"] for p in detector_path(con, 2711606, 3339563)}
    assert seasons == {0, 1, 2, 3}    # same column in all four seasons


def test_koi_3132_matches_eclipsing_binary(con):
    """A current NASA planet candidate whose period and epoch match a deep EB 132 arcsec away."""
    r = vet_signal(con, "KOI-3132.01")
    assert r["verdict"] == "contamination suspected"
    assert r["suspects"][0]["kic"] == 9541127
    assert r["suspects"][0]["mechanism"] == "Direct-PRF"


def test_rr_lyrae_family_contains_every_published_child(con):
    f = family(con, 7198959)
    got = {e["echo"] for e in f["echoes"]}
    published = set()
    with open(os.path.join(ROOT, "data", "eval", "Results-Final.txt"), encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if "RR-Lyr" in line and not line.startswith("#"):
                published.add(line.split()[0])
    assert len(published) == 269
    assert published <= got


def test_confirmed_planet_is_not_flagged(con):
    r = vet_signal(con, "KOI-72.01")   # Kepler-10 b
    assert r["verdict"] != "contamination suspected"


def test_uncatalogued_star_gets_estimated_positions(con):
    # KIC 5689121 (an Astra candidate) was never a Kepler target; position from public astrometry
    r = vet(con, 5689121, 13.8, ra=285.90786, dec=40.94198, kepmag=16.332)
    assert r["target"]["catalogued"] is False
    assert len(r["target"]["positions"]) == 4
    assert r["verdict"] == "no known conflict detected"


def test_outside_field_abstains(con):
    r = vet(con, None, 3.0, 100.0, 1e-3, ra=10.0, dec=-30.0, kepmag=12.0)
    assert r["verdict"] == "insufficient evidence"


def test_position_estimator_is_accurate(con):
    s = leave_one_out(con, n=150)
    assert s["within_2px_pct"] >= 95


@pytest.mark.skipif(shutil.which("node") is None or not os.path.isdir(os.path.join(ROOT, "web", "node_modules")),
                    reason="needs node and `npm ci` in web/")
def test_browser_engine_matches_cli(con, tmp_path):
    """The browser (Relate WASM + web/phantom.js) returns the same verdicts and rankings as the CLI."""
    cases = [{"signal": "KOI-3132.01"}, {"signal": "002711606-01"}, {"signal": "KOI-72.01"},
             {"kic": 5689121, "ra": 285.90786, "dec": 40.94198, "kepmag": 16.332, "period": 13.8, "depth": 0.001},
             {"family": 9541127}]
    path = tmp_path / "cases.json"
    path.write_text(json.dumps(cases))
    out = subprocess.run(["node", os.path.join(ROOT, "web", "parity.mjs"), str(path)], capture_output=True,
                         text=True, check=True, timeout=600)
    web = json.loads(out.stdout)["results"]
    for case, w in zip(cases, web):
        if "family" in case:
            py = family(con, case["family"])
            assert sorted(e["echo"] for e in py["echoes"]) == w["echoes"]
            continue
        py = vet_signal(con, case["signal"]) if "signal" in case else vet(con, case["kic"], case["period"],
                                                                         depth=case["depth"], ra=case["ra"],
                                                                         dec=case["dec"], kepmag=case["kepmag"])
        assert py["verdict"] == w["verdict"]
        assert py["why"] == w["why"]
        assert [(s["signal"], s["mechanism"]) for s in py["suspects"]] == \
               [(s["signal"], s["mechanism"]) for s in w["suspects"]]
