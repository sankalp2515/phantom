// Plays back the verified MCP run from docs/agent-demo.md (Dec 10, 2026): two read-only tool calls.
import { reduced, watch } from "./site.js";

const STEPS = [
  { who: "user", html: "Screen Kepler signal <b>002711606-01</b> before telescope follow-up. State the verdict, the source, the seasonal evidence and the next check.", wait: 900 },
  { who: "tool", html: `<div class="call">vet_known_signal(signal_id="002711606-01")</div><div class="ret">verdict: contamination suspected<br>source: KIC 3339563 · 1,990″ away · period ratio 1:1</div>`, wait: 1500 },
  { who: "tool", html: `<div class="call">explain_route(kic=2711606, source_kic=3339563)</div><div class="ret">same detector column in 4 of 4 seasons<br>0 column hops · 500–501 rows apart</div>`, wait: 1500 },
  { who: "agent", html: "Contamination suspected. KIC 3339563 is 1,990″ away, far outside any sky search, but the two stars share a CCD column in every season. Before booking telescope time, fold the archival target pixels at the binary’s eclipse times. This is a catalogue screen, not a disposition.", wait: 5200 },
];

export function mountAgent(box) {
  const log = box.querySelector(".log"), btn = box.querySelector(".pause");
  const nodes = STEPS.map((s) => {
    const d = document.createElement("div");
    d.className = `msg ${s.who}`;
    d.innerHTML = `<span class="who">${{ user: "YOU", tool: "PHANTOM MCP", agent: "AGENT" }[s.who]}</span>${s.html}`;
    log.appendChild(d);
    return d;
  });
  if (reduced) { nodes.forEach((n) => n.classList.add("in")); if (btn) btn.hidden = true; return; }
  let i = 0, timer = 0, paused = false, visible = false;
  const step = () => {
    if (paused || !visible) return;
    if (i === STEPS.length) { nodes.forEach((n) => n.classList.remove("in")); i = 0; timer = setTimeout(step, 600); return; }
    nodes[i].classList.add("in");
    timer = setTimeout(step, STEPS[i++].wait);
  };
  watch(box, (v) => { visible = v; clearTimeout(timer); if (v) step(); });
  btn?.addEventListener("click", () => {
    paused = !paused;
    btn.textContent = paused ? "Play" : "Pause";
    btn.setAttribute("aria-label", paused ? "Play the agent transcript" : "Pause the agent transcript");
    clearTimeout(timer);
    if (paused) nodes.forEach((n) => n.classList.add("in")); else step();
  });
}
