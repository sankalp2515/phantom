"""Evidence report: the two real Kepler cases, evidence-limited cases, reproducibility, CLI and MCP surfaces."""
import json
import os
import re
import subprocess
import sys

import pytest
import relate

from phantom import report
from phantom.vet import vet, vet_signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "phantom.rl")


@pytest.fixture(scope="module")
def con():
    c = relate.connect(DB, read_only=True)
    yield c
    c.close()


def _report(con, res, inputs=None):
    return report.build(con, res, inputs or {"command": "test"}, DB)


def test_four_season_detector_case(con):
    rep = _report(con, vet_signal(con, "002711606-01"))
    s = rep["suspected_source"]
    assert rep["verdict"] == "contamination suspected"
    assert (s["kic"], s["mechanism"], s["role"]) == (3339563, "Col-Anomaly", "suspected source")
    assert {r["season"] for r in s["column_routes"]} == {0, 1, 2, 3}
    assert all(r["columns_apart"] == 0 for r in s["column_routes"])
    assert [c["status"] for c in rep["coverage"]["seasons"]] == ["measured"] * 4
    # the far-away source is outside the aperture, so the report must not send the user to a centroid test
    assert "centroid shift will not point at it" in rep["next_checks"][0]


def test_koi_3132_names_source_with_checkable_direction(con):
    rep = _report(con, vet_signal(con, "KOI-3132.01"))
    s = rep["suspected_source"]
    assert (s["kic"], s["mechanism"]) == (9541127, "Direct-PRF")
    # NASA's pipeline measured the in-transit light offset toward the west; the binary sits at PA 240
    assert s["position_angle_deg"] == 240
    assert "position angle 240 deg" in rep["next_checks"][0]
    ids = {x["signal"] for x in rep["same_clock_ruled_out"]["shown"]}
    assert "KOI-3132.01" not in ids and "KEB-009541127-pri" not in ids


def test_kic_5689121_rules_out_kepler_169_e_with_a_reason(con):
    """A public amateur investigation hand-checked Kepler-169 e (4.4' away, near-identical period)."""
    res = vet(con, 5689121, 13.769448, 2455630.245431 - 2454900, 2348e-6, ra=285.907827, dec=40.941988,
              kepmag=16.332)
    rep = _report(con, res)
    assert rep["verdict"] == "no known conflict detected"
    assert rep["suspected_source"] is None
    assert [c["status"] for c in rep["coverage"]["seasons"]] == ["estimated"] * 4
    near = {x["signal"]: x for x in rep["same_clock_ruled_out"]["shown"]}
    assert "period differs by 5.9 sigma" in near["KOI-505.01"]["ruled_out_because"]
    assert round(near["KOI-505.01"]["sep"]) == 263
    assert any("estimated from catalogued neighbours" in u for u in rep["uncertainty"])
    assert any("no catalogued signal" in c for c in rep["next_checks"])


def test_outside_field_reports_insufficient_evidence_and_what_was_not_tested(con):
    rep = _report(con, vet(con, None, 7.0, 133.0, 5e-4, ra=10.0, dec=-30.0, kepmag=12.0))
    assert rep["verdict"] == "insufficient evidence"
    assert rep["coverage"]["placed_seasons"] == 0
    assert rep["coverage"]["routes_checked"][-1].startswith("detector: not tested")
    assert "no Kepler detector position" in rep["next_checks"][0]
    assert "no catalogued neighbours" in report.markdown(rep)


def test_period_only_input_asks_for_the_epoch(con):
    rep = _report(con, vet(con, 9541295, 0.53665, None, 42e-6))
    assert rep["verdict"] == "insufficient evidence"
    assert rep["suspected_source"]["role"] == "period-only match"
    assert rep["suspected_source"]["tsig"] is None
    assert rep["next_checks"][0].startswith("Supply the transit epoch")


def test_report_is_reproducible_and_bound_to_the_audited_graph(con):
    a = _report(con, vet_signal(con, "KOI-3132.01"))
    b = _report(con, vet_signal(con, "KOI-3132.01"))
    assert a == b
    assert report.markdown(a) == report.markdown(b)
    with open(os.path.join(ROOT, "data", "PROVENANCE.md"), encoding="utf-8") as f:
        audited = re.search(r"\| phantom\.rl \|[^|]*\| ([0-9a-f]{16}) \|", f.read()).group(1)
    assert a["provenance"]["graph"]["sha256_16"] == audited
    assert (a["provenance"]["graph"]["stars"], a["provenance"]["graph"]["signals"]) == (19803, 48790)


def _cli(*args):
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONPATH": ROOT}
    return subprocess.run([sys.executable, "-m", "phantom", *args], cwd=ROOT, env=env, capture_output=True,
                          text=True, encoding="utf-8", timeout=120)


def test_cli_report_and_unchanged_vet(tmp_path):
    out = tmp_path / "r.md"
    r = _cli("report", "--signal", "002711606-01", "--out", str(out))
    assert r.returncode == 0, r.stderr
    md = out.read_text(encoding="utf-8")
    assert "# Phantom evidence report: 002711606-01" in md and "## Provenance" in md
    assert "Reproduce: `phantom report --signal 002711606-01`" in md
    j = _cli("report", "--signal", "KOI-3132.01", "--json")
    assert json.loads(j.stdout)["suspected_source"]["kic"] == 9541127
    v = _cli("vet", "--signal", "KOI-3132.01", "--json")
    assert set(json.loads(v.stdout)) == {"kic", "period", "epoch", "depth", "target", "checked", "verdict", "why",
                                         "suspects", "signal"}
    bad = _cli("report", "--kic", "4914709", "--period", "0")
    assert bad.returncode != 0 and "period must be finite" in bad.stderr


def test_mcp_evidence_report_matches_cli():
    pytest.importorskip("mcp")
    from phantom import mcp_server
    out = mcp_server.evidence_report(signal_id="002711606-01")
    assert out["report"]["suspected_source"]["kic"] == 3339563
    assert out["markdown"].startswith("# Phantom evidence report: 002711606-01")
    assert mcp_server.vet_known_signal("002711606-01")["suspects"][0]["kic"] == 3339563
