from phantom import verify


def test_verify_passes_on_the_committed_graphs():
    assert verify.run() is True


def test_verify_fails_when_a_claim_does_not_hold(monkeypatch, capsys):
    monkeypatch.setattr(verify, "KEPLER_SHA16", "0000000000000000")   # pretend the README quoted another graph
    assert verify.run() is False
    assert "FAIL  phantom.rl checksum" in capsys.readouterr().out
