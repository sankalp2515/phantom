# Demo video: 1 min 55 s (the rules allow up to 2 minutes)

Record the browser at 1440×900 with both graphs already cached in OPFS (open `app.html?ex=koi3132` and `app.html?ex=toi3063` once before recording).
Voice-over is in quotes. Keep the cursor still while you speak. Pause half a second before each click.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00–0:10 | Landing page, hero | "AI can now find a planet-like dip in a star's light in seconds. What it can't tell you is whether the dip came from that star at all." |
| 0:10–0:22 | Scroll to "Light reaches your star three ways" | "Telescopes see thousands of stars through one detector, and light leaks: across the sky, through the optics, and along the CCD columns. NASA rejected 2,162 of Kepler's candidates because the light came from another star." |
| 0:22–0:40 | `app.html?ex=koi3132`: verdict, then the graph walk | "This is KOI-3132.01, still listed by NASA as a planet candidate. Phantom walks a Relate graph of Kepler's detector and finds an eclipsing binary 132 arcseconds away, same period, same transit time. Its light curve is the binary's, scaled down." |
| 0:40–0:57 | Example **A dip from 1,990″ away**: the four season lanes in the graph walk | "Sometimes the source is half a degree away. The spacecraft rolls every quarter, and this star lands on the same CCD column as a binary in all four seasons. A nearby-star search can never find that. The graph walk does." |
| 0:57–1:20 | TESS tab, **TOI-3063.01**: verdict and the 21″ pixel map, then the predicted transit times | "And this is today. We checked all 5,219 open TESS candidates. Six have a known Gaia eclipsing binary closer than one 21-arcsecond TESS pixel, on the same clock, deep enough to make the dip. Four have no follow-up observations yet. Phantom gives the next transit times, so an observer can check the binary first." |
| 1:20–1:33 | Landing page, "Measured on 1,859 published cases" | "On 1,567 historical Kepler cases with a published source, Phantom names it first in all but one, cuts the shortlist from twenty-two stars to three, and flags none of 2,741 confirmed planets. With the transit times shifted, the TESS check finds nothing." |
| 1:33–1:48 | Landing page, the recorded MCP run (or a live agent calling `vet_toi`) | "Agents get the same graph through read-only MCP tools. The agent finds the source, asks for the detector path, and recommends the next check before anyone books telescope time." |
| 1:48–1:55 | Back to the hero | "Phantom. Is that dip really from your star? Built on Relate." |

Checklist before recording
- [ ] `?ex=` links work: `app.html?ex=koi3132`, `?ex=column`, `?ex=toi3063`
- [ ] No other tab holds the OPFS store (one worker per store)
- [ ] Numbers on screen match the README
- [ ] Under 2:00 total (a hard rule); no login screens; English captions on; your own recording, no third-party music
