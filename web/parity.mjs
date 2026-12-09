// Run Phantom's browser engine under Node on the same cases as the Python CLI and print JSON.
// Used by tests/test_parity.py: the browser and the CLI must return the same verdicts and rankings.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import init, { RelateDb } from "@relate/relate-wasm";
import { load, vet, vetSignal, family } from "./phantom.js";

const here = new URL(".", import.meta.url);
await init({ module_or_path: readFileSync(new URL("node_modules/@relate/relate-wasm/relate_bg.wasm", here)) });
const db = new RelateDb();
const t0 = Date.now();
load(db, JSON.parse(gunzipSync(readFileSync(new URL("data/graph.json.gz", here))).toString()));
const loadMs = Date.now() - t0;
const cases = JSON.parse(readFileSync(process.argv[2], "utf-8"));
const out = { load_ms: loadMs, results: [] };
for (const c of cases) {
  let r;
  if (c.signal) r = vetSignal(db, c.signal);
  else if (c.family) { const f = family(db, c.family); r = { echoes: f.echoes.map((e) => e.echo).sort(), stars: f.stars }; }
  else r = vet(db, c);
  out.results.push(r);
}
process.stdout.write(JSON.stringify(out));
