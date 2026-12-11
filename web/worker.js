// Relate runs here, in a dedicated worker: OPFS persistence only works off the page thread.
// First visit: load the snapshot into opfs://phantom-<version>. Later visits: open it and go.
import init, { RelateDb } from "./relate/relate.js";
import { load, run, vet, vetSignal, family, detectorPath, resolveTarget, params, prfReach, skySep } from "./phantom.js";
import * as Q from "./queries.js";
import { loadTess, vetToi, vetTess, AROUND } from "./tess.js";

// The OPFS store is named after the snapshot it holds, so a new snapshot never reuses a stale cache.
let STORE = "phantom";
let db = null;
const post = (msg) => self.postMessage(msg);

async function fetchSnapshot() {
  const res = await fetch("./data/graph.json.gz");
  const total = Number(res.headers.get("content-length")) || 0;
  let done = 0, last = 0;
  const counted = res.body.pipeThrough(new TransformStream({
    transform(chunk, ctl) {
      done += chunk.byteLength;
      if (done - last > 65536 || done === total) { last = done; post({ type: "progress", label: "download", done, total }); }
      ctl.enqueue(chunk);
    },
  }));
  const stream = counted.pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

function totals() {
  const one = (q) => run(db, q)[0].n;
  const nodes = ["Star", "Signal", "Column", "Module", "Output"].map((l) => one(`MATCH (n:${l}) RETURN count(n) AS n`));
  const rels = ["IMAGED_ON", "NEXT", "HAS_SIGNAL", "HAS_OUTPUT"].map((r) => one(`MATCH ()-[x:${r}]->() RETURN count(x) AS n`));
  return { nodes: nodes.reduce((a, b) => a + b, 0), rels: rels.reduce((a, b) => a + b, 0) };
}

function counts() {
  return {
    stars: run(db, "MATCH (s:Star) RETURN count(s) AS n")[0].n,
    signals: run(db, "MATCH (g:Signal) RETURN count(g) AS n")[0].n,
    columns: run(db, "MATCH (c:Column) RETURN count(c) AS n")[0].n,
  };
}

let inited = null;
const ensureInit = () => (inited ??= init());   // one WASM start, shared by the Kepler and TESS stores

async function open(m = {}) {
  await ensureInit();
  // A TESS link builds the small TESS store first (about 3 s), so its answer does not wait for the Kepler graph.
  if (m.tessFirst) { try { await openTess(); } catch (e) { /* the TESS query reports its own error */ } }
  const meta = await (await fetch("./data/snapshot.json")).json();
  STORE = `phantom-${meta.hash.slice(0, 12)}`;
  let storage = "OPFS";
  try {
    db = await RelateDb.open(`opfs://${STORE}`);
  } catch (e) {
    storage = "memory";
    db = new RelateDb();
  }
  let c = { stars: 0 };
  try { c = counts(); } catch (e) { /* empty store */ }
  const complete = c.stars === meta.stars && c.signals === meta.signals && c.columns === meta.columns;
  if (c.stars && !complete) { db.reset(); c = { stars: 0 }; }   // a half-built cache from an interrupted load
  const t0 = performance.now();
  let loaded = false;
  if (!c.stars) {
    const snap = await fetchSnapshot();
    post({ type: "progress", label: "snapshot downloaded", done: 0, total: 1, snapshot: {
      stars: snap.stars.length, signals: snap.signals.length, positions: snap.imaged.length } });
    db.begin();   // all or nothing: an interrupted load leaves no partial graph behind
    try {
      load(db, snap, (label, done, total) => post({ type: "progress", label, done, total }));
      db.commit();
    } catch (err) {
      try { db.rollback(); } catch (e) { /* already rolled back */ }
      throw err;
    }
    c = counts();
    loaded = true;
  }
  post({ type: "ready", storage, loaded, ms: Math.round(performance.now() - t0), counts: c });
}


// ---- the graph walk: the subgraph behind one answer, for the page to draw (read-only queries)
const P = Q.PHYSICS;
// every star within 5 NEXT hops of the target's column, in the same season
const WALK = `
UNWIND $positions AS pos
MATCH (c0:Column {key: pos.key})
MATCH path = (c0)-[:NEXT]-{0,5}(c:Column)<-[b:IMAGED_ON {season: pos.season}]-(p:Star)
WHERE p.kic <> $kic
OPTIONAL MATCH (p)-[:HAS_SIGNAL]->(g:Signal)
RETURN pos.season AS season, c.col AS cnum, min(length(path)) AS hops, p.kic AS kic, b.row AS row,
       b.output AS output, count(g) AS nsig`;
// signals with nearly the same period anywhere in the graph, whatever the route: the look-alikes
const SAME_CLOCK = `
MATCH (p:Star)-[:HAS_SIGNAL]->(s:Signal)
WHERE s.period > $lo AND s.period < $hi AND p.kic <> $kic
RETURN p.kic AS kic, p.ra AS ra, p.dec AS dec, p.kepmag AS kepmag, s.id AS signal, s.src AS src,
       s.period AS period, s.epoch AS epoch, s.depth AS depth ORDER BY s.id`;
const NEAR = `
MATCH (p:Star) WHERE point.distance(p.loc, point({longitude: $ra, latitude: $dec})) < $m AND p.kic <> $kic
RETURN p.kic AS kic, p.ra AS ra, p.dec AS dec, p.kepmag AS kepmag`;

function sigmas(period, epoch, p2, e2) {
  const pshort = Math.min(period, p2);
  const psig = Math.abs(period - p2) / (P.PF1 * pshort ** P.PF2);
  if (epoch === null || e2 === null || e2 === undefined) return [psig, null];
  const dt = e2 - epoch;
  return [psig, Math.abs(dt - Math.round(dt / pshort) * pshort) / (Math.SQRT2 * P.TF1 * pshort ** P.TF2)];
}

function walk(m) {
  const t0 = performance.now();
  const res = m.signalId ? vetSignal(db, m.signalId) : vet(db, m.args);
  const t = res.target, kic = res.kic ?? -1;
  const vetMs = performance.now() - t0;
  const rows = t.positions.length
    ? run(db, WALK, { positions: t.positions.map((p) => ({ key: p.key, season: p.season })), kic }) : [];
  const reachT = prfReach(t.kepmag || 0);
  const near = run(db, NEAR, { ra: t.ra, dec: t.dec, m: 9000 * Q.M_PER_ARCSEC, kic })
    .map((s) => ({ ...s, sep: skySep(t.ra, t.dec, s.ra, s.dec) }));
  const sky = near.filter((s) => s.sep < Math.max(reachT, prfReach(s.kepmag || 0)));
  const field = near.filter((s) => s.sep < 2600);
  const reached = [...new Set([...rows.map((w) => w.kic), ...sky.map((s) => s.kic)])];
  const signals = reached.length
    ? run(db, "MATCH (p:Star)-[:HAS_SIGNAL]->(g:Signal) WHERE p.kic IN $k RETURN count(g) AS n", { k: reached })[0].n : 0;
  const named = new Set(res.suspects.map((s) => s.signal).concat(res.signal ? [res.signal] : []));
  const width = 2 * P.P_SIGMA * P.PF1 * res.period ** P.PF2;
  const ruled = run(db, SAME_CLOCK, { lo: res.period - width, hi: res.period + width, kic })
    .filter((r) => !named.has(r.signal))
    .map((r) => {
      const [psig, tsig] = sigmas(res.period, res.epoch, r.period, r.epoch);
      const why = psig >= P.P_SIGMA ? `period ${psig.toFixed(1)}σ off`
        : tsig !== null && tsig >= P.T_SIGMA && !P.NO_EPOCH_MATCH.some((x) => r.signal.startsWith(x)) ? `transit time ${tsig.toFixed(1)}σ off`
        : "timing matches, no route reaches it";
      return { ...r, sep: skySep(t.ra, t.dec, r.ra, r.dec), psig, tsig, why };
    })
    .sort((a, b) => (a.psig + (a.tsig || 0)) - (b.psig + (b.tsig || 0)));
  const kics = [...new Set(res.suspects.map((s) => s.kic))];
  const coords = kics.length ? run(db, "MATCH (s:Star) WHERE s.kic IN $k RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec", { k: kics }) : [];
  return { res, walk: rows, sky, field, reached: reached.length, signals, ruled, coords,
           ms: { vet: Math.round(vetMs), all: Math.round(performance.now() - t0) } };
}

// ---- TESS: a second store (its own :Star/:Signal labels), built on first use from data/tess.json.gz
let tdb = null, tdoc = null, tstorage = "OPFS", topening = null;
async function openTess() {
  if (tdb) return;
  if (topening) return topening;
  topening = (async () => {
    await ensureInit();
    post({ type: "progress", label: "tess download", done: 0, total: 1 });
    const bytes = await (await fetch("./data/tess.json.gz")).arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
    tdoc = JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
    let d;
    try { d = await RelateDb.open(`opfs://phantom-tess-${hash}`); } catch (e) { tstorage = "memory"; d = new RelateDb(); }
    let n = 0;
    try { n = run(d, "MATCH (g:Signal) RETURN count(g) AS n")[0].n; } catch (e) { /* empty */ }
    const t0 = performance.now(), built = n !== tdoc.signals.length;
    if (built) {
      if (n) d.reset();
      d.begin();
      try { loadTess(d, tdoc, (label, done, total) => post({ type: "progress", label, done, total })); d.commit(); }
      catch (err) { try { d.rollback(); } catch (e) { /* noop */ } throw err; }
    }
    tdb = d;
    post({ type: "progress", label: "tess ready", done: 1, total: 1, built, ms: Math.round(performance.now() - t0), storage: tstorage });
  })();
  try { await topening; } finally { topening = null; }
}

async function tessCheck(m) {
  await openTess();
  const t0 = performance.now();
  const res = m.toi ? vetToi(tdb, tdoc, m.toi) : vetTess(tdb, tdoc, m.args);
  const ms = performance.now() - t0;
  const C = tdoc.constants;
  const around = run(tdb, AROUND, { ra: res.ra, dec: res.dec, radius_m: C.RADIUS * C.M_PER_ARCSEC });
  const totals = { stars: tdoc.stars.length, signals: tdoc.signals.length };
  return { res, around, ms: Math.round(ms), totals, storage: tstorage,
           query: tdoc.neighbours.trim(), constants: C };
}

const handlers = {
  walk,
  tess: (m) => tessCheck(m),
  totals: () => totals(),
  vet: (m) => vet(db, m.args),
  vetSignal: (m) => vetSignal(db, m.signalId),
  family: (m) => family(db, m.kic),
  path: (m) => detectorPath(db, m.kic, m.source),
  sky: () => run(db, "MATCH (s:Star) RETURN s.ra AS ra, s.dec AS dec, s.kepmag AS m, EXISTS { (s)-[:HAS_SIGNAL]->() } AS sig"),
  near: (m) => run(db, `MATCH (s:Star) WHERE point.distance(s.loc, point({longitude: $ra, latitude: $dec})) < $r
                        RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec, s.kepmag AS m`, m.args),
  profile: (m) => {
    const a = m.args;
    const t = resolveTarget(db, a);
    const env = JSON.parse(db.execute("PROFILE " + Q.PATHWAYS, JSON.stringify(params(db, a.period, a.epoch, t))));
    const { rows, ...rest } = env;
    return rest;
  },
  cypher: (m) => {
    const env = JSON.parse(db.execute(m.query, m.params ? JSON.stringify(m.params) : null, { readOnly: true }));
    return env;
  },
};

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "open") {
    try { await open(m); } catch (err) { post({ type: "error", error: String(err && err.message || err) }); }
    return;
  }
  try {
    const t0 = performance.now();
    const result = await handlers[m.type](m);
    post({ type: "result", id: m.id, result, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    post({ type: "result", id: m.id, error: String(err && err.message || err) });
  }
};
