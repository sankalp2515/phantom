"""Phantom for TESS: the store, the Cypher match and the verdicts, on committed public data (data/tess)."""
import os
import subprocess
import sys

import pytest

from phantom import tess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "tess.rl")

pytestmark = pytest.mark.skipif(not os.path.exists(DB), reason="tess.rl not built (phantom tess-build)")


@pytest.fixture(scope="module")
def con():
    return tess.connect(DB)


# Open TESS planet candidates with a faint Gaia DR3 eclipsing binary closer than one 21" TESS pixel that runs on the
# same clock (found by Phantom, 10 Dec 2026; none named in ExoFOP comments at the time).
FINDINGS = {
    "TOI-3063.01": "Gaia DR3 5258610764422238208",
    "TOI-3143.01": "Gaia DR3 5853391820057551616",
    "TOI-3258.01": "Gaia DR3 5190786869949701248",
    "TOI-4870.01": "Gaia DR3 5409588485596696832",
    "TOI-4876.01": "Gaia DR3 5352014650847002368",
}


@pytest.mark.parametrize("toi,source", sorted(FINDINGS.items()))
def test_open_candidates_with_gaia_binary(con, toi, source):
    r = tess.vet_toi(con, toi)
    assert r["disposition"] == "PC"
    assert r["verdict"] == "contamination suspected", r["why"]
    top = r["matches"][0]
    assert top["star"] == source and top["src"] == "GaiaEB"
    assert top["sep"] < 21 and top["psig"] < 1 and top["tsig"] < 5 and top["plausible"]
    assert len(r["next_transits_bjd"]) == 3


def test_tfopwg_resolved_twin(con):
    # TFOPWG retired TOI-1183.01 as an NEB with "same ephemeris as TIC 1718201850 (TOI-1351.01)"
    r = tess.vet_toi(con, "TOI-1351.01")
    assert any(m["signal"] == "TOI-1183.01" for m in r["matches"])


def test_epoch_shift_breaks_the_match(con):
    r = tess.vet_toi(con, "TOI-3143.01")
    shifted = tess.vet(con, r["period"], r["epoch"] + r["period"] / 2, r["depth"], r["ra"], r["dec"], r["tmag"])
    assert all(m["star"] != FINDINGS["TOI-3143.01"] for m in shifted["matches"])
    assert shifted["verdict"] != "contamination suspected"


def test_missing_epoch_is_only_a_lead(con):
    r = tess.vet_toi(con, "TOI-3143.01")
    lead = tess.vet(con, r["period"], None, r["depth"], r["ra"], r["dec"], r["tmag"])
    assert lead["verdict"] == "insufficient evidence"


def test_far_from_anything(con):
    r = tess.vet(con, 3.3, 2459000.5, 0.001, 10.0, -30.0, 11.0)
    assert r["verdict"] == "no known conflict detected" and r["matches"] == []


def test_dilution():
    assert tess.needed_depth(0.01, 10.0, 10.0) == pytest.approx(0.02)
    assert tess.needed_depth(0.01, 10.0, 15.0) == pytest.approx(0.01 * (1 + 100))


def test_cli_and_mcp_agree(con):
    out = subprocess.run([sys.executable, "-m", "phantom", "tess", "--toi", "3258.01", "--tess-db", DB],
                         capture_output=True, text=True, cwd=ROOT, check=True).stdout
    assert "CONTAMINATION SUSPECTED" in out and FINDINGS["TOI-3258.01"] in out
    mcp = pytest.importorskip("phantom.mcp_server")
    os.environ["PHANTOM_TESS_DB"] = DB
    r = mcp.vet_toi("3258.01")
    assert r["verdict"] == "contamination suspected" and r["matches"][0]["star"] == FINDINGS["TOI-3258.01"]


def test_eclipsing_binary_on_the_target(con):
    r = tess.vet_toi(con, "TOI-3142.01")
    assert r["verdict"] == "eclipsing binary at this position"
    assert r["matches"][0]["same_star"] and r["matches"][0]["ratio"] == 2


def test_period_alias_is_only_a_lead(con):
    # matches TOI-3064.01's transit times, but only at a 1:4 period ratio
    r = tess.vet_toi(con, "TOI-3064.01")
    assert r["verdict"] == "insufficient evidence" and "alias" in r["why"]


def test_control_has_no_chance_suspects():
    import json
    ev = json.load(open(os.path.join(ROOT, "eval", "tess.json")))
    assert ev["control_half_period_shift"].get("contamination suspected", 0) == 0
    assert sorted(f["toi"] for f in ev["flagged"]) == sorted(FINDINGS) + ["TOI-5008.01"]


def test_toi_id_forms_and_helpful_error(con):
    a = tess.vet_toi(con, "3142")            # a bare host number means .01, as ExoFOP lists it
    b = tess.vet_toi(con, "TOI-3142.01")
    assert a["toi"] == b["toi"] == "TOI-3142.01" and a["verdict"] == b["verdict"]
    with pytest.raises(KeyError, match="such as 3063.01"):
        tess.vet_toi(con, "99999.01")
