// Relate runs here, in a dedicated worker: OPFS persistence only works off the page thread.
// First visit: load the snapshot into opfs://phantom-<version>. Later visits: open it and go.
import init, { RelateDb } from "./relate/relate.js";
import { load, run, vet, vetSignal, family, detectorPath, resolveTarget, params } from "./phantom.js";
import * as Q from "./queries.js";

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

function counts() {
  return {
    stars: run(db, "MATCH (s:Star) RETURN count(s) AS n")[0].n,
    signals: run(db, "MATCH (g:Signal) RETURN count(g) AS n")[0].n,
    columns: run(db, "MATCH (c:Column) RETURN count(c) AS n")[0].n,
  };
}

async function open() {
  await init();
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

const handlers = {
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
    try { await open(); } catch (err) { post({ type: "error", error: String(err && err.message || err) }); }
    return;
  }
  try {
    const t0 = performance.now();
    const result = handlers[m.type](m);
    post({ type: "result", id: m.id, result, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    post({ type: "result", id: m.id, error: String(err && err.message || err) });
  }
};
