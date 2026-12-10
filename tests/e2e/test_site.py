"""The judge's path through the live site, in a real browser, on the real Relate WASM engine.

Every verdict the browser shows is compared with the report `phantom report` (the Python CLI)
wrote for the same inputs, and the graph walk's look-alike list with the report's.
"""
import json
import re

import pytest

from conftest import ROOT, Page

REPORTS = ROOT / "web" / "data" / "reports"
BUILD_MS = 120_000
EXAMPLES = ["koi3132", "column", "astra", "kepler10", "periodonly", "outfield"]


def report(name):
    return json.loads((REPORTS / f"{name}.json").read_text(encoding="utf-8"))


def open_app(p: Page, query="", reduced=True, theme="dark"):
    """Open app.html with query, wait for Relate to be ready and for the answer and walk to land."""
    pg = p.page
    pg.emulate_media(reduced_motion="reduce" if reduced else "no-preference")
    sep = "&" if query else ""
    pg.goto(f"{BASE}/app.html?theme={theme}{sep}{query}")
    pg.wait_for_selector(".app.ready", timeout=BUILD_MS)
    return pg


def wait_answer(pg, walk=True):
    pg.wait_for_selector("[data-verdict]:not([hidden]) .state", timeout=30_000)
    pg.wait_for_function("!document.querySelector('.app').classList.contains('busy')", timeout=30_000)
    if walk:
        pg.wait_for_selector("[data-funnel]:not([hidden])", timeout=30_000)
    return pg.inner_text("[data-verdict] .state").strip().lower()


def painted(pg, sel):
    """Share of the canvas's pixels with anything drawn on them."""
    return pg.evaluate("""(sel) => {
        const c = document.querySelector(sel), g = c.getContext('2d');
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
        return n / (d.length / 16);
    }""", sel)


@pytest.fixture(autouse=True)
def _base(base_url):
    global BASE
    BASE = base_url


# ---------------------------------------------------------------- pages and engine

@pytest.mark.parametrize("path", ["index.html", "app.html", "case.html", "method.html"])
def test_every_page_loads_clean(page, path):
    page.page.goto(f"{BASE}/{path}")
    page.page.wait_for_load_state("networkidle")
    assert page.page.title()
    assert page.errors == [], page.errors
    assert page.own_failures() == [], page.own_failures()


def test_engine_builds_the_whole_graph(page, shots):
    pg = open_app(page)
    status = pg.inner_text("[data-status]")
    assert "19,803" in status and "48,790" in status and "23,155" in status, status
    # nothing on the boot screen is left over the map
    pg.wait_for_function("getComputedStyle(document.querySelector('.boot')).visibility === 'hidden'", timeout=3000)
    assert page.errors == []


def test_second_visit_opens_from_opfs(browser, base_url, tmp_path):
    """A returning visitor: the graph is saved in OPFS on the first visit and opened, not rebuilt, on the next."""
    ctx = browser.browser_type.launch_persistent_context(str(tmp_path / "profile"), headless=True)
    try:
        for i, expect in enumerate(["saved in this browser", "opened from cache"]):
            pg = ctx.new_page()
            pg.goto(f"{base_url}/app.html")
            pg.wait_for_selector(".app.ready", timeout=BUILD_MS)
            status = pg.inner_text("[data-status]")
            assert expect in status, (i, status)
            pg.close()
    finally:
        ctx.close()


# ---------------------------------------------------------------- every worked example, browser vs CLI

@pytest.mark.parametrize("name", EXAMPLES)
def test_example_matches_cli_report(page, name):
    pg = open_app(page, f"ex={name}")
    verdict = wait_answer(pg)
    rep = report(name)
    assert verdict == rep["verdict"], (name, verdict, rep["verdict"])
    # the walk's look-alikes are the report's "same clock, ruled out" list
    ruled = set(filter(None, pg.get_attribute("canvas.app-walk", "data-ruled").split(" ")))
    expect = {r["signal"] for r in rep["same_clock_ruled_out"]["shown"]}
    assert expect <= ruled, (name, expect - ruled)
    assert len(ruled) == rep["same_clock_ruled_out"]["total"], (name, sorted(ruled))
    # the suspected source in the report is a suspect node in the walk
    src = rep.get("suspected_source")
    if src:
        assert str(src["kic"]) in pg.get_attribute("canvas.app-walk", "data-suspects").split(" ")
    # the walk drew its lanes and nodes
    assert painted(pg, "canvas.app-walk") > 0.01
    # evidence panel and CLI command for the same inputs
    ev = pg.inner_text("[data-evidence]")
    assert f"graph sha256 {rep['provenance']['graph']['sha256_16']}" in ev
    assert f"Same-period signals ruled out {rep['same_clock_ruled_out']['total']}" in ev.replace("\n", " ")
    assert re.search(rf"ex={name}\b", pg.url)
    assert page.errors == [], page.errors


def test_walk_lanes_follow_detector_coverage(page):
    pg = open_app(page, "ex=column")
    wait_answer(pg)
    assert pg.get_attribute("canvas.app-walk", "data-lanes") == "0 1 2 3"
    pg2 = page.page
    pg2.goto(f"{BASE}/app.html?ex=outfield")
    pg2.wait_for_selector(".app.ready", timeout=BUILD_MS)
    wait_answer(pg2)
    assert pg2.get_attribute("canvas.app-walk", "data-lanes") == ""


def test_family_mode(page):
    pg = open_app(page, "ex=rrlyr")
    state = wait_answer(pg, walk=False)
    assert state == "a family of 336 echoes", state   # `phantom family --kic 7198959` finds the same 336
    assert pg.get_attribute("[data-view-btn=walk]", "disabled") is not None
    assert pg.get_attribute(".field", "data-view") == "sky"
    assert pg.is_hidden("[data-funnel]")


# ---------------------------------------------------------------- your own inputs

def test_custom_candidate_by_typing(page):
    pg = open_app(page)
    pg.click("[role=tab][data-mode=new]")
    pg.fill("input[name=kic]", "5689121")
    pg.fill("input[name=period]", "13.769448")
    pg.fill("input[name=epoch]", "797.245431")
    pg.fill("input[name=depth]", "2348")
    # KIC 5689121 has no catalogued signal, so it is not a node yet: Phantom asks where it is
    pg.click("[data-go]")
    wait_answer(pg, walk=False)
    assert "give RA, Dec and Kp" in pg.inner_text("[data-verdict] .why")
    pg.click(".more summary")
    pg.fill("input[name=ra]", "285.907827")
    pg.fill("input[name=dec]", "40.941988")
    pg.fill("input[name=kepmag]", "16.332")
    pg.click("[data-go]")
    assert wait_answer(pg) == report("astra")["verdict"]
    assert "kic=5689121" in pg.url and "period=13.769448" in pg.url
    # the shared link reproduces the answer
    url = pg.url
    pg.goto(url)
    pg.wait_for_selector(".app.ready", timeout=BUILD_MS)
    assert wait_answer(pg) == report("astra")["verdict"]
    assert pg.input_value("input[name=kic]") == "5689121"


def test_custom_signal_link(page):
    pg = open_app(page, "signal=KOI-72.01")
    assert wait_answer(pg) == "known signal"
    assert pg.input_value("input[name=signal]") == "KOI-72.01"


def test_epoch_decides_kepler10(page):
    """Same star and period: the catalogued transit time is a known signal, a shifted one is not."""
    pg = open_app(page, "kic=11904151&period=0.83749133&epoch=131.574756")
    assert wait_answer(pg) == "known signal"
    pg.goto(f"{BASE}/app.html?kic=11904151&period=0.83749133&epoch=131.993501665")
    pg.wait_for_selector(".app.ready", timeout=BUILD_MS)
    assert wait_answer(pg) == "no known conflict detected"


@pytest.mark.parametrize("fill,message", [
    ({"kic": "9541295"}, "A period in days is needed."),
    ({"period": "3.2"}, "Enter a KIC number, or RA and Dec"),
])
def test_input_errors_are_explained(page, fill, message):
    pg = open_app(page)
    pg.click("[role=tab][data-mode=new]")
    for k, v in fill.items():
        pg.fill(f"input[name={k}]", v)
    pg.click("[data-go]")
    wait_answer(pg, walk=False)
    assert pg.inner_text("[data-verdict] .state") == "Could not check"
    assert message in pg.inner_text("[data-verdict] .why")
    assert pg.is_hidden("[data-funnel]")
    assert page.errors == []


def test_unknown_signal_is_explained(page):
    pg = open_app(page)
    pg.click("[role=tab][data-mode=known]")
    pg.fill("input[name=signal]", "KOI-99999.01")
    pg.click("[data-go]")
    wait_answer(pg, walk=False)
    assert pg.inner_text("[data-verdict] .state") == "Could not check"


# ---------------------------------------------------------------- the graph walk view

def test_views_switch_and_tooltips(page, shots):
    pg = open_app(page, "ex=column", reduced=False)
    wait_answer(pg)
    pg.wait_for_timeout(6500)   # let the walk finish building
    pg.locator(".app .field").screenshot(path=str(shots / "walk-dark.png"))
    assert painted(pg, "canvas.app-walk") > 0.02
    # hover the target node: its properties come from the query rows
    box = pg.locator("canvas.app-walk").bounding_box()
    found = None
    for fx in [x / 100 for x in range(6, 20)]:
        for fy in [y / 100 for y in range(40, 62, 2)]:
            pg.mouse.move(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy)
            if "on" in (pg.get_attribute("[data-walk-tip]", "class") or ""):
                found = pg.inner_text("[data-walk-tip]")
                break
        if found:
            break
    assert found and ":Star" in found, found
    pg.click("[data-view-btn=local]")
    pg.wait_for_timeout(900)
    assert pg.get_attribute(".field", "data-view") == "local"
    pg.locator(".app .field").screenshot(path=str(shots / "around-dark.png"))
    pg.click("[data-view-btn=sky]")
    pg.wait_for_timeout(600)
    assert pg.is_hidden("canvas.app-walk")
    assert painted(pg, "canvas.app-sky") > 0.005
    pg.locator(".app .field").screenshot(path=str(shots / "field-dark.png"))
    pg.click("[data-view-btn=walk]")
    pg.click("[data-replay]")
    assert page.errors == []


def test_light_theme(page, shots):
    pg = open_app(page, "ex=koi3132", reduced=False, theme="light")
    wait_answer(pg)
    pg.wait_for_timeout(6500)
    assert pg.evaluate("document.documentElement.dataset.theme") == "light"
    pg.locator(".app .field").screenshot(path=str(shots / "walk-light.png"))
    pg.screenshot(path=str(shots / "app-light.png"), full_page=True)
    # the walk is drawn in the light palette: its ink is dark, not the dark theme's near-white
    ink = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")
    assert ink.lower() == "#0b0c0d"
    assert painted(pg, "canvas.app-walk") > 0.02
    # switching theme while a walk is on screen keeps it drawn
    pg.click("button.theme")
    pg.wait_for_timeout(700)
    assert pg.evaluate("document.documentElement.dataset.theme") == "dark"
    assert painted(pg, "canvas.app-walk") > 0.02
    assert page.errors == []


def test_full_page_dark(page, shots):
    pg = open_app(page, "ex=astra", reduced=False)
    wait_answer(pg)
    pg.wait_for_timeout(6500)
    pg.screenshot(path=str(shots / "app-dark.png"), full_page=True)


def test_reduced_motion_draws_final_state_at_once(page):
    pg = open_app(page, "ex=koi3132", reduced=True)
    wait_answer(pg)
    pg.wait_for_timeout(150)
    assert painted(pg, "canvas.app-walk") > 0.02


# ---------------------------------------------------------------- layout and access

@pytest.mark.parametrize("width", [375, 768, 1024])
def test_no_horizontal_overflow(page, shots, width):
    page.page.set_viewport_size({"width": width, "height": 900})
    pg = open_app(page, "ex=column")
    wait_answer(pg)
    over = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
    pg.screenshot(path=str(shots / f"app-{width}.png"), full_page=False)
    assert over <= 1, f"{over}px of horizontal overflow at {width}px"
    vb = pg.locator("[data-viewbar]").bounding_box()
    assert vb["x"] >= 0 and vb["x"] + vb["width"] <= width + 1


def test_controls_have_names_and_keyboard_works(page):
    pg = open_app(page, "ex=column")
    wait_answer(pg)
    unnamed = pg.evaluate("""() => [...document.querySelectorAll('.app button')].filter(b => !b.hidden && b.offsetParent
        && !(b.getAttribute('aria-label') || b.textContent.trim())).length""")
    assert unnamed == 0
    pg.focus("[data-view-btn=local]")
    pg.keyboard.press("Enter")
    assert pg.get_attribute("[data-view-btn=local]", "aria-pressed") == "true"
    label = pg.get_attribute("canvas.app-walk", "aria-label")
    assert "stars reached" in label and "002711606-01" in label


def test_home_page_app_works(page):
    pg = page.page
    pg.emulate_media(reduced_motion="reduce")
    pg.goto(f"{BASE}/index.html")
    pg.locator("[data-app]").scroll_into_view_if_needed()
    pg.click("[data-app] [data-ex=column]")
    pg.wait_for_selector("[data-app].ready", timeout=BUILD_MS)
    assert wait_answer(pg) == "contamination suspected"
    assert "?" not in pg.url or "ex=" not in pg.url   # the home page does not rewrite its URL
    assert page.errors == []


# ---------------------------------------------------------------- TESS (a second Relate store)

# Expected answers from `phantom tess --toi X` (tests/test_tess_parity.py checks the engines agree on 700+ TOIs)
TESS = {
    "toi3063": ("contamination suspected", "Gaia DR3 5258610764422238208"),
    "toi4870": ("contamination suspected", "Gaia DR3 5409588485596696832"),
    "toi3142": ("eclipsing binary at this position", "Gaia DR3 5854299913520272000"),
    "toi1832": ("same signal as another toi", "TOI-4044.01"),
    "toi3064": ("insufficient evidence", None),
    "toi700": ("no known conflict detected", None),
}


@pytest.mark.parametrize("name", list(TESS))
def test_tess_example(page, name):
    pg = open_app(page, f"ex={name}")
    verdict = wait_answer(pg)
    want, lead = TESS[name]
    assert verdict == want, (name, verdict)
    matches = (pg.get_attribute("canvas.app-tess", "data-matches") or "").split("|")
    if lead:
        assert matches[0] == lead, matches
    assert pg.get_attribute(".field", "data-view") == "tess"
    assert pg.is_visible("canvas.app-tess") and pg.is_hidden("canvas.app-walk")
    assert painted(pg, "canvas.app-tess") > 0.005
    assert "phantom tess --toi" in pg.inner_text("[data-route]")
    assert "nodes in the TESS graph" in pg.inner_text("[data-funnel]")
    assert page.errors == [], page.errors


def test_tess_typed_toi_and_link(page):
    pg = open_app(page)
    pg.click("[role=tab][data-mode=tess]")
    assert pg.is_visible(".examples[data-set=tess]") and pg.is_hidden(".examples[data-set=kepler]")
    pg.fill("input[name=toi]", "3258.01")             # the TOI- prefix is optional, as in the CLI
    pg.click("[data-go]")
    assert wait_answer(pg) == "contamination suspected"
    assert "Gaia DR3 5190786869949701248" in pg.inner_text("[data-verdict] .why")
    assert "toi=3258.01" in pg.url
    pg.goto(pg.url)
    pg.wait_for_selector(".app.ready", timeout=BUILD_MS)
    assert wait_answer(pg) == "contamination suspected"


def test_tess_position_mode_and_errors(page):
    pg = open_app(page)
    pg.click("[role=tab][data-mode=tess]")
    pg.click("[data-mode=tess] .more summary")
    pg.fill("input[name=tra]", "99.2")
    pg.fill("input[name=tdec]", "-58.0")
    pg.fill("input[name=tperiod]", "3.1")
    pg.fill("input[name=tepoch]", "2000.5")          # a BTJD, not a full BJD: explained, not guessed
    pg.click("[data-go]")
    wait_answer(pg, walk=False)
    assert "full BJD" in pg.inner_text("[data-verdict] .why")
    pg.fill("input[name=tepoch]", "2459000.5")
    pg.click("[data-go]")
    assert wait_answer(pg) == "no known conflict detected"
    assert "tperiod=3.1" in pg.url
    pg.fill("input[name=tra]", "")
    pg.click("[data-go]")
    wait_answer(pg, walk=False)
    assert "Give both RA and Dec" in pg.inner_text("[data-verdict] .why")
    assert page.errors == []


def test_tess_then_kepler_switches_views(page, shots):
    pg = open_app(page, "ex=toi3063", reduced=False)
    wait_answer(pg)
    pg.wait_for_timeout(3500)
    pg.locator(".app .field").screenshot(path=str(shots / "tess-dark.png"))
    assert pg.is_hidden("[data-ex=column]")             # the Kepler examples come back with a Kepler tab
    pg.click("[role=tab][data-mode=known]")
    pg.click("[data-ex=column]")
    assert wait_answer(pg) == "contamination suspected"
    assert pg.get_attribute(".field", "data-view") == "walk"
    assert pg.is_hidden("canvas.app-tess")
    assert "nodes in the graph" in pg.inner_text("[data-funnel]")
    assert page.errors == []
