import { near, fmt, reduced } from "./site.js";
import { mountSky } from "./sky.js";
import { mountCurve } from "./curve.js";
import { mountRoutes } from "./routes.js";
import { mountRoll } from "./roll.js";
import { mountAgent } from "./agent.js";
import { mountWord } from "./word.js";
import { mountApp } from "./app.js";
import { renderStats } from "./stats.js";

mountSky(document.querySelector(".hero .sky"));
mountCurve(document.querySelector(".hero-curve"), { axes: false, bars: false });
mountCurve(document.querySelector("[data-curve]"));
mountRoutes(document.querySelector("[data-routes]"));
mountRoll(document.querySelector("#roll"));
mountAgent(document.querySelector("[data-agent]"));
mountWord(document.querySelector("[data-word]"));
renderStats(document.querySelector("[data-stats]"));

// the product builds its graph only when the visitor comes near it, or asks
const app = document.querySelector("[data-app]");
const ctl = mountApp(app, { autostart: false });
near(app, () => ctl.start(), "200px");

// lanes diagram: SMIL pulses, with a pause
const lanes = document.querySelector("[data-lanes]");
const svg = lanes.querySelector("svg"), lp = lanes.querySelector(".pause");
if (reduced) { svg.pauseAnimations(); lp.hidden = true; }
lp.addEventListener("click", () => {
  const paused = svg.animationsPaused();
  paused ? svg.unpauseAnimations() : svg.pauseAnimations();
  lp.textContent = paused ? "Pause" : "Play";
  lp.setAttribute("aria-label", paused ? "Pause the diagram" : "Play the diagram");
});
void fmt;
