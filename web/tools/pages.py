"""Build app.html, case.html and method.html from index.html's head, nav, app frame and footer,
so every page shares one header, one footer and one product frame.

  python web/tools/pages.py
"""
import json
import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
src = (WEB / "index.html").read_text(encoding="utf-8")
HEAD = src[: src.index("<body>")]
NAV = src[src.index('<a class="skip"'): src.index('<main id="main">')]
a0 = src.index("<!-- the product, same module as app.html -->")
APP = src[a0: src.index("\n    </div>\n  </section>", a0)]
FOOT = src[src.index('<footer class="foot">'): src.index("</footer>") + 9]


def page(name, title, desc, current, body, script):
    head = re.sub(r"<title>.*?</title>", f"<title>{title}</title>", HEAD)
    head = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + desc, head)
    head = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + title, head)
    nav = NAV.replace(f'<a href="{current}">', f'<a href="{current}" aria-current="page">') if current else NAV
    html = (f"{head}<body>\n{nav}<main id=\"main\">\n{body}\n</main>\n"
            f"<div class=\"wrap\">{FOOT}</div>\n<script type=\"module\" src=\"js/{script}\"></script>\n</body>\n</html>\n")
    (WEB / name).write_text(html, encoding="utf-8")


APP_BODY = f"""  <section class="work" aria-labelledby="h1">
    <div class="wrap">
      <div class="intro">
        <h1 id="h1">Check a candidate.</h1>
        <p>Enter a Kepler star with the dip's period and transit time, or pick a worked example. Phantom walks every route light can take to that star and tests each signal on the way.</p>
      </div>
      {APP.replace(' data-deeplink="off"', '')}
    </div>
  </section>
  <section class="doc-section" aria-labelledby="read-h" style="min-height:auto">
    <div class="wrap">
      <h2 id="read-h">How to read the answer.</h2>
      <div class="verdicts">
        <div class="verdict contam"><div class="state">Contamination suspected</div><p class="why">A star that can reach yours carries a signal with a matching period and transit time, and the depths make sense. Check its pixels before you book telescope time.</p></div>
        <div class="verdict clear"><div class="state">No known conflict detected</div><p class="why">No catalogued signal on any reachable star matches. That rules out known sources only; it does not confirm a planet.</p></div>
        <div class="verdict insuff"><div class="state">Insufficient evidence</div><p class="why">Phantom has no detector position for the star, so it cannot check the detector routes. It says so rather than guess.</p></div>
      </div>
    </div>
  </section>"""

CASE_BODY = """  <section class="page-head" aria-labelledby="h1">
    <div class="wrap" data-enter>
      <h1 id="h1"><span style="white-space:nowrap">KOI-3132.01</span> is a planet candidate. Its dip most likely belongs to a binary.</h1>
      <p class="lede">NASA still lists KOI-3132.01 (KIC 9541295) as a candidate. Phantom matched its period and transit time to the eclipsing binary KIC 9541127, 132″ away, and the archival light curves agree. This is our analysis of public data, not a NASA disposition; difference images have not been rebuilt.</p>
      <div class="actions" style="margin-top:32px">
        <a class="btn primary" href="app.html?ex=koi3132">Run this check in Phantom <span class="arr" aria-hidden="true">→</span></a>
        <a class="btn" href="https://github.com/sankalp2515/phantom/blob/main/docs/koi3132.md">Read the analysis notes</a>
      </div>
      <canvas class="hero-curve" data-strip role="img" aria-label="KOI-3132.01's light curve folded on the binary's period, with the binary's light curve on top."></canvas>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="rec-h">
    <div class="wrap">
      <h2 id="rec-h">NASA's own records disagree.</h2>
      <div class="scroll-x">
      <table class="records">
        <thead><tr><th>Record</th><th>What it says about KOI-3132.01</th><th>What it means</th></tr></thead>
        <tbody>
          <tr><td>Cumulative KOI table</td><td><b>CANDIDATE</b>, Robovetter score <b>0.000</b></td><td>Still listed as a planet candidate, with zero confidence.</td></tr>
          <tr><td>Certified False Positive table</td><td><b>POSSIBLE PLANET</b>, "target is source" = 1</td><td>The working group judged the light to come from the target.</td></tr>
          <tr><td>Positional probabilities</td><td>On target <b>1.9 × 10⁻⁴</b>; unknown background <b>0.9998</b></td><td>Almost certainly not the target, but the source is unknown.</td></tr>
          <tr><td>False positive probability</td><td>FPP <b>1.00</b>, sources searched within <b>0.96″</b></td><td>A false positive, under a model that never looked 132″ away.</td></tr>
          <tr class="ours"><td>Phantom</td><td><span class="mark-ok">KIC 9541127</span> 132″ away, period and epoch match</td><td>Names the source, the route, and the check to run next.</td></tr>
        </tbody>
      </table>
      </div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="lc-h">
    <div class="wrap two" style="align-items:start">
      <div>
        <h2 id="lc-h">The candidate copies the binary's whole light curve.</h2>
        <div class="prose">
          <p>We folded 15 quarters of Kepler photometry for both stars on the binary's 0.5366512-day period. The binary changes brightness all the way round its orbit. A planet makes one dip and nothing else.</p>
          <p><strong>Outside the dip, where a planet would be flat, KOI-3132.01 follows the binary: correlation 0.82.</strong> The best fit puts 151 ± 9 ppm of the binary's light in the candidate's aperture, a 16σ detection. Three unrelated stars folded the same way give 0.9σ, 0.6σ and −0.1σ.</p>
        </div>
        <table class="data-table" style="margin-top:28px">
          <thead><tr><th>Model, 100 phase bins</th><th>χ²</th></tr></thead>
          <tbody><tr><td>Flat, no signal</td><td>282.2</td></tr><tr><td>A planet: one dip, flat elsewhere</td><td>106.9</td></tr><tr class="us"><td>The binary's light curve, scaled</td><td>25.6</td></tr></tbody>
        </table>
      </div>
      <div class="panel curve-box">
        <div class="actions" style="margin-bottom:14px">
          <button class="btn sm" type="button" data-show="binary" aria-pressed="true">Binary's curve</button>
          <button class="btn sm" type="button" data-show="planet" aria-pressed="false">Planet model</button>
          <button class="btn sm" type="button" data-replay>Replay</button>
        </div>
        <canvas data-curve role="img" aria-label="KOI-3132.01 folded on the binary's period, with the binary's scaled light curve and, optionally, a one-dip planet model."></canvas>
        <div class="legend"><span><i class="dot" style="--c:var(--ink)"></i>KOI-3132.01</span><span><i style="--c:var(--fit)"></i>binary, scaled</span><span><i style="--c:var(--ink-3)"></i>planet model</span></div>
      </div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="rt-h">
    <div class="wrap">
      <h2 id="rt-h">Two physical routes, both open.</h2>
      <div class="two">
        <div class="prose">
          <p><strong>Sky.</strong> The binary (Kp 12.56) spreads light up to about 178″. The candidate sits 132″ away, inside that reach.</p>
          <p><strong>Detector.</strong> In all four seasons the two stars land on the same CCD column, 0 to 1 columns and about 33 rows apart, so charge from the binary can bleed along it.</p>
          <p>The data cannot tell the two routes apart. Phantom reports the sky route first because the candidate is inside the binary's reach. Two neighbours with the same period, KOI-4182.01 and KOI-7189.01, are already false positives.</p>
        </div>
        <div class="seasons case-seasons" data-case-seasons></div>
      </div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="lim-h">
    <div class="wrap two">
      <div>
        <h2 id="lim-h">What this does not show.</h2>
        <div class="prose">
          <p>This is our analysis of public data, not a NASA disposition, and we found no publication on KOI-3132.01. We used the Kepler pipeline's centroid measurements and did not rebuild difference images. A planet much shallower than the 48 ppm dip could still hide under the contamination.</p>
        </div>
      </div>
      <div class="panel code">
        <div class="bar-top"><span>reproduce</span><button class="copy" type="button" data-copy="#repro">Copy</button></div>
        <pre id="repro">python -m pip install -e ".[analysis]"
python analysis/koi3132_lightcurve.py /path/to/cache
python analysis/koi3132_plot.py
python analysis/koi3132_control.py /path/to/cache</pre>
      </div>
    </div>
  </section>"""

METHOD_BODY = """  <section class="page-head" aria-labelledby="h1">
    <div class="wrap" data-enter>
      <h1 id="h1">How Phantom checks a dip, and how well.</h1>
      <p class="lede">A graph of Kepler's detector and sky, one Cypher statement per question, and an evaluation against every published attribution we could test.</p>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="g-h">
    <div class="wrap two" style="align-items:center">
      <div>
        <h2 id="g-h">The telescope, as a graph.</h2>
        <div class="prose">
          <p><code>phantom.rl</code> is one Relate file: <strong>21</strong> modules, <strong>84</strong> readout outputs, <strong>23,155</strong> CCD columns chained to their neighbours, <strong>19,803</strong> stars placed on a column in each of four seasons, and <strong>48,790</strong> catalogued signals.</p>
          <p>Sky distance uses a point index. The detector route is a quantified path over the column chain. Both run in the same statement.</p>
        </div>
      </div>
      <div class="panel" style="padding:20px">
        <svg class="schema" viewBox="0 0 560 300" role="img" aria-label="Schema: Module HAS_OUTPUT Output; Column NEXT Column; Star IMAGED_ON Column with season, row and column; Star HAS_SIGNAL Signal">
          <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" style="fill:var(--ink-3)"/></marker></defs>
          <g style="font:500 13px var(--f-mono)">
            <path id="e1" d="M110 60H210" style="stroke:var(--ink-3);fill:none" marker-end="url(#ar)"/>
            <path id="e2" d="M130 150H250" style="stroke:var(--ink-3);fill:none" marker-end="url(#ar)"/>
            <path id="e3" d="M330 150H430" style="stroke:var(--ink-3);fill:none" marker-end="url(#ar)"/>
            <path id="e4" d="M80 175V240" style="stroke:var(--ink-3);fill:none" marker-end="url(#ar)"/>
            <path d="M300 172 C 340 230, 260 230, 290 175" style="stroke:var(--accent-ink);fill:none;stroke-width:1.6" marker-end="url(#ar)"/>
            <rect x="20" y="40" width="90" height="40" rx="6" style="fill:var(--bg);stroke:var(--line-2)"/><text x="65" y="65" text-anchor="middle" style="fill:var(--ink)">Module</text>
            <rect x="210" y="40" width="90" height="40" rx="6" style="fill:var(--bg);stroke:var(--line-2)"/><text x="255" y="65" text-anchor="middle" style="fill:var(--ink)">Output</text>
            <rect x="30" y="130" width="100" height="44" rx="22" style="fill:var(--bg);stroke:var(--ink)"/><text x="80" y="157" text-anchor="middle" style="fill:var(--ink)">Star</text>
            <rect x="250" y="130" width="80" height="44" rx="6" style="fill:var(--bg);stroke:var(--accent-ink)"/><text x="290" y="157" text-anchor="middle" style="fill:var(--ink)">Column</text>
            <rect x="430" y="130" width="110" height="44" rx="6" style="fill:var(--bg);stroke:var(--line-2)"/><text x="485" y="157" text-anchor="middle" style="fill:var(--ink-2)">Column</text>
            <rect x="30" y="240" width="100" height="40" rx="6" style="fill:var(--bg);stroke:var(--line-2)"/><text x="80" y="265" text-anchor="middle" style="fill:var(--ink)">Signal</text>
            <g style="fill:var(--ink-3);font-size:11px"><text x="160" y="52">HAS_OUTPUT</text><text x="140" y="142">IMAGED_ON</text><text x="140" y="196">{season, row, col}</text><text x="350" y="142">NEXT</text><text x="90" y="214">HAS_SIGNAL</text><text x="250" y="250" style="fill:var(--accent-ink)">-[:NEXT]-{0,5}-</text></g>
          </g>
        </svg>
      </div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="q-h">
    <div class="wrap">
      <h2 id="q-h">One statement walks every route.</h2>
      <div class="two" style="align-items:start">
        <div class="prose">
          <p><strong>Sky.</strong> Every catalogued star close enough that its light can reach yours, by its brightness.</p>
          <p><strong>Optics.</strong> Stars at the mirrored position through the field centre, where reflections land.</p>
          <p><strong>Detector.</strong> For each season, every star within five columns of yours on the same module, by walking the column chain.</p>
          <p>Then, in the same statement, each signal on those stars is tested against your period and transit time with DR25's tolerances (Coughlin 2014; Thompson 2018).</p>
        </div>
        <div class="panel code"><div class="bar-top"><span>queries.py · PATHWAYS</span><button class="copy" type="button" data-copy="#pathways">Copy</button></div><pre id="pathways" data-pathways></pre></div>
      </div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="e-h">
    <div class="wrap">
      <h2 id="e-h">Agreement with 1,859 published attributions.</h2>
      <div class="prose" style="margin-bottom:28px">
        <p>Kepler DR25 traced 1,859 contaminated signals to a parent star. DR25 marks 1,567 of them as clean (flag 0); the rest have an uncertain parent. Phantom never sees the answers. The labels come from the method Phantom re-implements, so this measures a faithful implementation, not accuracy on new candidates.</p>
      </div>
      <div class="scroll-x"><table class="data-table" data-arms></table></div>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="i-h">
    <div class="wrap">
      <h2 id="i-h">Checks that do not depend on timing.</h2>
      <div class="stats" data-independent></div>
      <p class="fine">Phantom can only name sources that have a catalogued signal, so it catches few of the centroid-offset false positives that DR25's own ephemeris match also missed.</p>
    </div>
  </section>

  <section class="doc-section" aria-labelledby="p-h">
    <div class="wrap two">
      <div>
        <h2 id="p-h">Same answers everywhere.</h2>
        <div class="prose"><p>The command line, the MCP server and this page run the same generated Cypher. A parity test runs the browser engine in Node against the Python CLI on every commit.</p></div>
      </div>
      <div class="panel code"><div class="bar-top"><span>MCP tools, all read-only</span></div><pre>vet_candidate(period_days, kic?, epoch_bkjd?, depth_ppm?, ra?, dec?)
vet_known_signal(signal_id)
explain_route(kic, source_kic)
find_family(source_kic, limit = 50)</pre></div>
    </div>
  </section>"""

page("app.html", "Phantom: check a Kepler candidate for contamination",
     "Check a Kepler planet candidate for light from another star, in your browser. Relate WASM, no server, no key.",
     "app.html", APP_BODY, "app-page.js")
page("case.html", "KOI-3132.01: a Kepler candidate whose dip most likely belongs to a binary 132\" away",
     "NASA lists KOI-3132.01 as a planet candidate. Phantom matched it to the eclipsing binary KIC 9541127 and the archival light curves agree. Our analysis, not a NASA disposition.",
     "case.html", CASE_BODY, "case-page.js")
page("method.html", "Phantom: method, evaluation and limits",
     "How Phantom models the Kepler detector as a Relate graph, the Cypher it runs, and how it compares with 1,859 published attributions.",
     "method.html", METHOD_BODY, "method-page.js")
print("ok")
