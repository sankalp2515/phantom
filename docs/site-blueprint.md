# Phantom website blueprint (Dec 10)

## 1. What we are building, for whom, and the pitch

**What:** Phantom checks a Kepler planet candidate for light from other stars. Give it a star and a dip; it names the star whose light most likely made the dip and shows the physical route the light took: across the sky, through the telescope's optics, or along a CCD column.

**For whom:** follow-up observers deciding where to spend telescope time; Planet Hunters volunteers; and the amateurs and AI agents now mining the Kepler archive for new signals.

**How it works:** one Relate file (`phantom.rl`) holds a graph of Kepler's detector and the sky: 21 modules, 84 readout outputs, 23,155 chained CCD columns, 19,803 stars and 48,790 catalogued signals. One Cypher query walks every route to the target and tests period and timing in the same statement. That same query runs in three places, all read-only:
- the CLI (embedded Python);
- an MCP server that an AI agent calls before it reports a planet;
- the browser (Relate WASM in a worker, cached in OPFS).

**Pitch:** *AI can now find a planet-like dip in seconds. It cannot tell you whether the dip came from that star. Kepler threw out 2,162 candidates because the light came from somewhere else, and the usual check, a bright star within a minute of arc, cannot see a route along the detector. Phantom walks a graph of the telescope itself and names the source before you book the telescope. It already points at one NASA still lists as a candidate: KOI-3132.01, whose dip follows an eclipsing binary 132″ away, point by point.*

## 2. Audience, competitors, feeling

| | |
|---|---|
| Primary visitor | Hackathon judges: Relate's engine authors and Neo4j developer-relations leads. They read Cypher, check claims, and give a page 60 seconds. |
| Secondary | Astronomers and amateurs, agent builders, Community Choice voters. |
| They need to believe | It is real (real NASA data), it works (live, measured), and the graph is the reason (a route nobody else can see). |
| Competitors on the page | 300+ gallery entries that look like a dark SaaS template with a dashboard. The bar to beat: Second Witness (interface parity), Groundwork (measured eval). |
| Feeling we want | **"Whoa, they found something."** The awe of the night sky, then the precision of an instrument, then trust from honest evidence. |
| AI tells we avoid (from the reference reels) | Cream background, blurry glow blobs, pill above the headline, eyebrow labels, coloured left borders, made-up stats, fade-in on every section, pulsing green dots, the words "seamless" and "quiet". |
| Premium moves we keep | Monumental type, one living hero moment tied to the product, real light and real shadow, generous empty space, one loud accent. |

## 3. Page structure (landing and product in one page)

| # | Section | Why it exists (the visitor's decision it supports) |
|---|---|---|
| 1 | **Hero.** The real Kepler field (19,803 stars from the graph). The cursor is a light: where it passes, light spills from bright stars onto their neighbours. H1 *Is that dip really from your star?* One hard fact. Actions: Check a candidate · Read the KOI-3132.01 case. | "What is this, and is it for me?" in 5 seconds. The motion *is* the product idea: light that leaks. |
| 2 | **The problem.** One dip, three routes the light can take (sky, optics, detector column), shown on the real detector. | Makes the invisible problem visible; explains why a nearby-star search is not enough. |
| 3 | **The moment: the telescope rolls.** Kepler turned 90° every quarter. Scroll through four seasons: the two stars land on different modules, yet share a column every time. | The one dealt scroll moment. It proves the graph is necessary: the route only exists in hardware topology. |
| 4 | **The case: KOI-3132.01.** NASA's conflicting records → Phantom names the binary → the light curve draws itself over the binary's. | Social proof without fake testimonials: a real, checkable finding. |
| 5 | **Try it (the product).** The live vetting app in an app frame, running on Relate WASM, with examples. | Conversion: the visitor uses the real thing. |
| 6 | **How it works, built on Relate.** One `.rl` file → CLI, MCP, browser. The Cypher, the schema as a pulsing diagram, PROFILE. | Judges' 30% criterion; shows depth. |
| 7 | **For AI agents.** The MCP transcript: the agent finds the source, asks for the route, and recommends a pixel check. | Agentic use (a stated judging criterion). |
| 8 | **Proof.** Clean-cohort agreement, 3.3 vs 22 stars to inspect, 0/272 for cones, 0/2,741 confirmed planets flagged, with the honest framing. | Trust; pre-empts "it's just a join". |
| 9 | **Questions** (the objections): Is this a planet detector? Is the data real? Why a graph? TESS? | Removes doubt before the close. |
| 10 | **Close and pricing.** Free, open source, MIT, no API key: `pip install`, MCP config, GitHub. Footer with credits. | The "pricing" answer, and the final action. |

## 4. Technical architecture

**Stack:** Vite + TypeScript, plain ES modules (no SPA framework).
- The page is static HTML written by hand: good SEO and fast first paint.
- Interactive parts are small modules loaded when they come near the viewport.
- Motion: GSAP (free, including ScrollTrigger) only for the one scroll moment. Everything else is CSS transitions and the Web Animations API.
- Sky and light: Canvas 2D (WebGL only if profiling demands it).
- The product engine (`phantom.js`, `queries.js`, `worker.js`, Relate WASM) is reused unchanged.
- Deployment: GitHub Pages through an Actions workflow, which serves `.wasm` correctly over HTTPS. Cloudflare Pages is the fallback.

```
web/
  index.html                 landing + product (static sections, one page)
  src/
    main.ts                  boots sections when they near the viewport
    engine/                  phantom.js, queries.js (generated), worker.js, relate/ (unchanged)
    sections/                hero-sky.ts, routes.ts, seasons.ts, case.ts, app.ts, proof.ts
    ui/                      button, card, app-frame, code-block, verdict, table (CSS + tiny TS)
    motion/                  enter.ts (hero, once), hover.ts, scrub.ts (the one moment), reduced.ts
    styles/                  tokens.css, base.css, layout.css, components.css
  public/data/               graph.json.gz, snapshot.json, eval.json, koi3132-phase.json
```

| Concern | Decision |
|---|---|
| Component hierarchy | Page → Section → Wrap → (Card / AppFrame / Figure / CodeBlock) → primitives (Button, Link, Tag, Stat). One card style, one button pair, one radius scale. |
| Design system | `tokens.css`: colour (60/30/10), a type scale (display, h1 to h3, body, mono), 4px spacing, radius, shadows, motion durations and easings. Every component reads tokens only. |
| State | The engine worker is the single source of truth. One tiny store (an event emitter) holds the graph status (loading / ready / error), the current query and the current result. Sections subscribe. No framework state library. |
| Routing | One page with hash anchors (`#try`, `#case`). Deep links `?ex=koi3132` preload an example. |
| Data fetching | The worker loads `graph.json.gz` once, caches it in OPFS (versioned by hash), and answers postMessage queries. Static JSON (eval, phase curve) loads when its section nears the viewport. |
| Loading state | The hero renders stars from a small pre-baked image instantly; the live graph builds in the background with a quiet progress line. "Try it" shows a building state with real progress (columns, stars, signals). |
| Error state | WASM or OPFS unavailable falls back to in-memory with a plain message. A query error appears in the verdict card and shows its field. Never a blank panel. |
| Empty state | "No signal on any star that can reach this one matches" is a real verdict with its explanation, never an empty table. |
| Accessibility | Semantic sections, one h1, headings in order, skip link, visible focus. Every canvas has a text equivalent (the verdict and table carry the full answer). Under reduced motion: no scrub, no flashlight, a static frame per season. Contrast at least 4.5:1. Keyboard-operable examples and form. |
| Responsive | Fluid type with `clamp()`. Grid 12 → 8 → 4 columns at 1440 / 1024 / 768 / 390. The seasons moment becomes a 2×2 still grid on phones; the app frame stacks. |
| Performance | Hero LCP under 1.5 s: no blocking JS, fonts subset and preloaded, the sky as a pre-baked image first. JS under 60 KB gzip excluding WASM; WASM and the snapshot load after first paint or on interaction. Canvas pauses offscreen. CLS 0. |
| SEO | Title and description naming the category; Open Graph image (the KOI-3132.01 figure); JSON-LD `SoftwareApplication`; real text in the HTML, not canvas. |
| Assets | SVG for diagrams; AVIF/WebP for the share image; no stock photos (the stars and the light curve are our pictures: real data). |

## 5. Pre-launch checklist (in dependency order)

| # | Item | How to verify | Tool | Failure it prevents |
|---|---|---|---|---|
| 1 | Content and numbers frozen | Every number on the page matches `eval/results.json` and `docs/koi3132.md` | `python -m phantom.export`, diff | Claims that disagree with the repo |
| 2 | Engine parity | Browser = CLI on the test cases | `pytest` (parity test) | A browser answer that differs from the CLI |
| 3 | Build passes | `vite build` with no warnings; output under budget | Vite, `du` | Broken deploy |
| 4 | Accessibility | No serious axe issues; keyboard-only walk through; reduced-motion walk through | axe DevTools, Lighthouse a11y, manual | Excluding users; judges' screen readers |
| 5 | Cross-browser | Chrome, Edge, Firefox, Safari (macOS and iOS): graph builds, OPFS or fallback, examples run | BrowserStack or real devices | "Doesn't load on my Mac" during judging |
| 6 | Responsive | 1440, 1024, 820, 768, 390, 320: no overflow, no overlap, tap targets 44 px | taste-skill `check.mjs` / `gate.mjs` | Broken phone layout in the video and for voters |
| 7 | Load-speed targets | LCP < 1.5 s, CLS 0, TBT < 200 ms on mid-tier mobile, 4G throttled | Lighthouse, WebPageTest | A slow first impression |
| 8 | Motion audit | Every animation passes Emil's rules; nothing scroll-faded except the one moment | `improve-animations` → `review-animations` skills | Janky or "AI-made" motion |
| 9 | SEO basics | Title, description, OG image, canonical, JSON-LD validate | Rich Results Test, OG debugger | An ugly share card on Devpost and social |
| 10 | Analytics | Privacy-friendly page views and the "example run" event (no personal data) | Plausible or GoatCounter | No signal on what judges try |
| 11 | Deploy and smoke test | The live URL loads cold in incognito; `?ex=koi3132` works; MIME `application/wasm` | curl `-I`, incognito | Demo link dead at judging time |
| 12 | Rollback plan | The last good build tagged; the Pages deployment can be re-run from that tag in 2 minutes; README links the CLI path as a fallback | git tags, Actions re-run | A bad push during judging with no way back |

## 6. Ready-to-use prompts

**Google Stitch, wireframe (fill in the chosen direction):**
> Landing page for "Phantom", a tool that checks whether a Kepler planet candidate's brightness dip is light from a different star. Sections:
> 1. Full-screen hero over a real star field, H1 "Is that dip really from your star?", two buttons.
> 2. "Three routes light can take" (sky, optics, detector column) on a detector diagram.
> 3. A 4-step "the telescope rolls" sequence on a 21-module CCD focal plane.
> 4. A case study table of conflicting NASA records plus a light-curve chart.
> 5. A live app frame with a form (KIC, period, epoch, depth), a verdict card and a results table.
> 6. A "built on Relate" code panel with a schema diagram.
> 7. An AI agent transcript.
> 8. Four honest stat tiles.
> 9. FAQ.
> 10. Open-source close with an install command.
>
> Style: [DIRECTION]. Desktop 1440 and mobile 390.

**Google Flow, visual mockup:** use the same brief per direction, asking for a photoreal screenshot of the hero and one inner section on a MacBook and an iPhone.
