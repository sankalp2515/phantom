// Run the browser's TESS engine under Node on the cases tests/test_tess_parity.py writes, and print JSON.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import init, { RelateDb } from "@relate/relate-wasm";
import { loadTess, vetToi, vetTess } from "./tess.js";

const here = new URL(".", import.meta.url);
await init({ module_or_path: readFileSync(new URL("node_modules/@relate/relate-wasm/relate_bg.wasm", here)) });
const db = new RelateDb();
const doc = JSON.parse(gunzipSync(readFileSync(new URL("data/tess.json.gz", here))).toString());
const t0 = Date.now();
loadTess(db, doc);
const loadMs = Date.now() - t0;
const cases = JSON.parse(readFileSync(process.argv[2], "utf-8"));
const out = { load_ms: loadMs, results: [] };
const t1 = Date.now();
for (const c of cases) {
  try { out.results.push(c.toi ? vetToi(db, doc, c.toi) : vetTess(db, doc, c)); }
  catch (e) { out.results.push({ error: String(e.message || e) }); }
}
out.vet_ms = Date.now() - t1;
process.stdout.write(JSON.stringify(out));
