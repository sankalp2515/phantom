import pytest

from phantom.vet import verdict, vet


def test_no_positions_means_insufficient_evidence():
    target = {"kic": None, "own": [], "positions": []}

    state, explanation = verdict(target, [], 7.0, 133.0)

    assert state == "insufficient evidence"
    assert "No detector positions" in explanation


@pytest.mark.parametrize(
    ("period", "epoch", "depth", "error"),
    [
        (0.0, None, None, "period must be finite and greater than zero"),
        (float("inf"), None, None, "period must be finite and greater than zero"),
        (7.0, None, -1.0, "depth must be finite and greater than zero"),
        (7.0, None, float("nan"), "depth must be finite and greater than zero"),
        (7.0, float("nan"), None, "epoch must be finite"),
    ],
)
def test_bad_vetting_values_fail_before_accessing_the_graph(period, epoch, depth, error):
    with pytest.raises(ValueError, match=error):
        vet(None, 4914709, period, epoch, depth)
