"""End-to-end fixtures: serve web/ locally and drive it with Playwright (Chromium).

Opt-in: these tests download nothing and run only with PHANTOM_E2E=1 and the Playwright
browser installed (`pip install playwright && python -m playwright install chromium`).
One browser context is shared by the session, so the Relate WASM graph is built once and
later pages open it from OPFS, as a returning visitor would.
"""
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
SHOTS = ROOT / "eval" / "e2e"

try:
    from playwright import sync_api
except ImportError:
    sync_api = None
if os.environ.get("PHANTOM_E2E") != "1" or sync_api is None:
    collect_ignore_glob = ["test_*.py"]


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def base_url():
    port = _free_port()
    proc = subprocess.Popen([sys.executable, str(WEB / "tools" / "serve.py"), str(port)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{port}"
    for _ in range(100):
        try:
            urllib.request.urlopen(url + "/app.html", timeout=1)
            break
        except OSError:
            time.sleep(0.1)
    else:
        proc.kill()
        pytest.fail("the local server did not start")
    yield url
    proc.kill()


@pytest.fixture(scope="session")
def browser():
    with sync_api.sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


@pytest.fixture(scope="session")
def context(browser):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    yield ctx
    ctx.close()


@pytest.fixture(scope="session")
def shots():
    SHOTS.mkdir(parents=True, exist_ok=True)
    return SHOTS


class Page:
    """A page plus the console errors and failed requests it produced."""

    def __init__(self, page):
        self.page = page
        self.errors = []
        self.failed = []
        page.on("console", lambda m: m.type == "error" and self.errors.append(m.text))
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed.append(r.url))

    def own_failures(self):
        # web fonts come from Google; everything else must be served by the site itself
        return [u for u in self.failed if "fonts.g" not in u]


@pytest.fixture
def page(context):
    p = context.new_page()
    wrapped = Page(p)
    yield wrapped
    p.close()
