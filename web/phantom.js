// Phantom in the browser: the same graph and the same Cypher as the Python CLI, running in Relate WASM.
// The Cypher text and physics constants are imported from queries.js, generated from phantom/queries.py.
// This file only loads the snapshot and labels/ranks the rows the graph returns (a port of phantom/vet.py).
import * as Q from "./queries.js";

const P = Q.PHYSICS;
const GAMMA = 0.358153282785417, ALPHA = 6.93385733756478, SIGMA = 4.0, STDEV = 0.790185331621022;

export function run(db, cypher, params) {
  const env = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null));
  if (env.error) throw new Error(typeof env.error === "string" ? env.error : JSON.stringify(env.error));
  return env.rows;
}

// ---- Load the snapshot with the same statements as phantom/build.py ----
export function load(db, snap, onProgress = () => {}) {
  for (const s of Q.SCHEMA) run(db, s);
  const batch = (cypher, rows, label, n = 5000) => {
    for (let i = 0; i < rows.length; i += n) {
      run(db, cypher, { rows: rows.slice(i, i + n) });
      onProgress(label, Math.min(i + n, rows.length), rows.length);
    }
  };
  batch(Q.LOAD_MODULES, snap.columns.map((c) => c[0]), "modules");
  batch(Q.LOAD_OUTPUTS, snap.outputs.map(([m, o]) => ({ m, o })), "outputs");
  const cols = [], next = [];
  for (const [m, lo, hi] of snap.columns) {
    for (let c = lo; c <= hi; c++) {
      cols.push({ key: `${m}-${c}`, m, c });
      if (c < hi) next.push({ a: `${m}-${c}`, b: `${m}-${c + 1}` });
    }
  }
  batch(Q.LOAD_COLUMNS, cols, "detector columns");
  batch(Q.LOAD_NEXT, next, "column links");
  batch(Q.LOAD_STARS, snap.stars.map(([kic, ra, dec, kepmag]) => ({ kic, ra, dec, kepmag })), "stars");
  batch(Q.LOAD_IMAGED, snap.imaged.map(([kic, season, module, channel, output, row, col]) =>
    ({ kic, season, module, channel, output, row, col, key: `${module}-${col}` })), "detector positions");
  batch(Q.LOAD_SIGNALS, snap.signals.map(([id, kic, src, period, epoch, duration, depth]) =>
    ({ id, kic, src, period, epoch, duration, depth })), "signals");
}

// ---- Physics (phantom/physics.py) ----
export const prfReach = (m) => (m <= 0 ? 55.0 : 55.0 * Math.sqrt(10 ** (-0.4 * m + 6.0) + 1.0));
export function skySep(ra1, dec1, ra2, dec2) {
  const r = Math.PI / 180;
  const c = Math.sin(dec1 * r) * Math.sin(dec2 * r) + Math.cos(dec1 * r) * Math.cos(dec2 * r) * Math.cos((ra1 - ra2) * r);
  return (Math.acos(Math.max(-1, Math.min(1, c))) / r) * 3600;
}
export function prfPlausible(childMag, parentMag, childDepth, parentDepth, sep) {
  if (Math.min(childDepth, parentDepth) <= 0 || childMag <= 0 || parentMag <= 0) return true;
  const att = (0.5 * GAMMA ** 2) / (sep ** 2 + GAMMA ** 2) + 0.5 * Math.exp(-((sep / ALPHA) ** 2));
  if (att <= 0) return false;
  const need = Math.log10(10 ** (-0.4 * (childMag - parentMag)) / att + 1.0) - SIGMA * STDEV;
  return Math.log10(parentDepth / childDepth) >= need;
}
export function mechanism(sep, reach, routes) {
  const vias = new Set(routes.map((r) => r.via));
  if (vias.has("sky") && sep < reach) return "Direct-PRF";
  const cols = routes.filter((r) => r.via === "column");
  if (cols.some((r) => r.xout && Math.abs(r.drow) <= P.ROW_TOL && Math.abs(r.dcol) <= P.COL_TOL)) return "Cross-Talk";
  if (cols.length) return "Col-Anomaly";
  if (vias.has("mirror")) return "Reflection";
  return "Direct-PRF";
}

let MAX_REACH = null;
function maxReach(db) {
  if (MAX_REACH === null) MAX_REACH = prfReach(run(db, "MATCH (s:Star) WHERE s.kepmag > 0 RETURN min(s.kepmag) AS m")[0].m);
  return MAX_REACH;
}

export function params(db, period, epoch, t) {
  const p = {
    period: +period, epoch: epoch === null || epoch === undefined ? null : +epoch,
    max_ratio: P.MAX_RATIO, pf1: P.PF1, pf2: P.PF2, tf1: P.TF1, tf2: P.TF2,
    p_sigma: P.P_SIGMA, t_sigma: P.T_SIGMA, no_epoch: P.NO_EPOCH_MATCH,
  };
  if (t) {
    const reachT = prfReach(t.kepmag);
    Object.assign(p, {
      kic: t.kic ?? -1, ra: t.ra, dec: t.dec, reach_t: reachT,
      max_reach_m: Math.max(reachT, maxReach(db)) * Q.M_PER_ARCSEC, m_per_arcsec: Q.M_PER_ARCSEC,
      mra: Math.min(Math.max((((2 * P.RA_CENT_DEG - t.ra) % 360) + 360) % 360, 0.1), 359.9),
      mdec: Math.min(Math.max(2 * P.DEC_CENT - t.dec, -89.9), 89.9), refl_deg: (2 * P.REFL_TOL) / 3600,
      positions: t.positions.filter((q) => q.key),
    });
  }
  return p;
}

// ---- Detector position for stars that are not in the graph (phantom/locate.py) ----
function solve3(A, b) {
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(A);
  if (Math.abs(d) < 1e-9) return null;
  return [0, 1, 2].map((k) => det(A.map((row, r) => row.map((v, c) => (c === k ? b[r] : v)))) / d);
}
function fit(pts) {
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, bx = 0, by = 0, bc = 0;
  for (const [x, y, v] of pts) { sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; bx += x * v; by += y * v; bc += v; }
  const sol = solve3([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, pts.length]], [bx, by, bc]);
  return sol ? sol[2] : null;
}
export function estimate(db, ra, dec, exclude = -1) {
  let rows = [];
  for (const radius of [300, 600, 1200]) {
    rows = run(db, Q.NEIGHBOURS, { ra, dec, radius_m: radius * Q.M_PER_ARCSEC, exclude });
    if (new Set(rows.map((r) => r.kic)).size >= 4) break;
  }
  const cosd = Math.cos((dec * Math.PI) / 180);
  const bySeason = new Map();
  for (const r of rows) (bySeason.get(r.season) || bySeason.set(r.season, []).get(r.season)).push(r);
  const out = [];
  for (const season of [...bySeason.keys()].sort()) {
    const rs = bySeason.get(season).sort((a, b) =>
      ((a.ra - ra) * cosd) ** 2 + (a.dec - dec) ** 2 - (((b.ra - ra) * cosd) ** 2 + (b.dec - dec) ** 2));
    const counts = new Map();
    for (const r of rs.slice(0, 5)) { const k = `${r.module}|${r.output}|${r.channel}`; counts.set(k, (counts.get(k) || 0) + 1); }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const same = rs.filter((r) => `${r.module}|${r.output}|${r.channel}` === best);
    if (same.length < 3) continue;
    const row = fit(same.map((r) => [(r.ra - ra) * cosd * 3600, (r.dec - dec) * 3600, r.row]));
    const col = fit(same.map((r) => [(r.ra - ra) * cosd * 3600, (r.dec - dec) * 3600, r.col]));
    if (row === null || col === null) continue;
    const [module, output, channel] = best.split("|").map(Number);
    out.push({ season, module, output, channel, row: Math.round(row), col: Math.round(col), n: same.length,
      estimated: true, key: `${module}-${Math.round(col)}` });
  }
  return { seasons: out, neighbours: new Set(rows.map((r) => r.kic)).size };
}

export function resolveTarget(db, { kic = null, ra = null, dec = null, kepmag = null } = {}) {
  if (kic !== null) {
    const rows = run(db, Q.TARGET, { kic });
    if (rows.length) {
      const t = rows[0];
      return { ...t, positions: t.positions.filter((q) => q.key), catalogued: true };
    }
  }
  if (ra === null || dec === null) {
    throw new Error(`KIC ${kic} has no catalogued signal in this graph; give RA, Dec and Kp so Phantom can place it on the detector`);
  }
  const est = estimate(db, ra, dec, kic ?? -1);
  return { kic, ra, dec, kepmag: kepmag || 0, own: [], positions: est.seasons, catalogued: false, neighbours: est.neighbours };
}

const pyRound = (x) => { // Python's round(): halves to even
  const f = Math.floor(x), d = x - f;
  if (d > 0.5) return f + 1; if (d < 0.5) return f; return f % 2 === 0 ? f : f + 1;
};
const r3 = (x) => Math.round(x * 1000) / 1000;
const pyStr = (x) => (x === null ? "None" : Number.isInteger(x) ? x.toFixed(1) : String(x)); // Python str(float)

export function suspects(db, t, period, epoch, depth, exclude = null) {
  const rows = run(db, Q.PATHWAYS, params(db, period, epoch, t));
  const out = [];
  for (const r of rows) {
    if (r.signal === exclude) continue;
    const sep = skySep(t.ra, t.dec, r.ra, r.dec);
    const reach = Math.max(prfReach(t.kepmag), prfReach(r.kepmag));
    const mech = mechanism(sep, reach, r.routes);
    const direction = depth === null || depth === undefined ? "unknown" : r.depth >= depth ? "source" : "echo";
    let plausible = true;
    if (mech === "Direct-PRF" && direction !== "unknown") {
      const [cm, pm] = direction === "source" ? [t.kepmag, r.kepmag] : [r.kepmag, t.kepmag];
      const [cd, pd] = direction === "source" ? [depth, r.depth] : [r.depth, depth];
      plausible = prfPlausible(cm, pm, cd, pd, sep);
    } else if (direction !== "unknown") {
      const ratio = direction === "source" ? r.depth / depth : depth / r.depth;
      plausible = !(ratio > 0.01 && ratio < 100);
    }
    const [p1, p2] = [period, r.period].sort((a, b) => a - b);
    const n = pyRound(p2 / p1);
    out.push({
      kic: r.kic, signal: r.signal, src: r.src, mechanism: mech, sep: Math.round(sep * 10) / 10,
      period: r.period, ratio: period <= r.period ? `1:${n}` : `${n}:1`, psig: r3(r.psig),
      tsig: r.tsig === null ? null : r3(r.tsig), depth: r.depth, kepmag: r.kepmag, direction, plausible, routes: r.routes,
    });
  }
  const score = (s) => s.psig + (s.tsig === null ? P.T_SIGMA : s.tsig);
  out.sort((a, b) => (!a.plausible - !b.plausible) || ((a.direction === "echo") - (b.direction === "echo"))
    || (b.depth - a.depth) || (score(a) - score(b)));
  return out;
}

// DR25 epoch residual (sigma) between the input and a signal already catalogued on the same star (vet.py own_epoch_sigma)
export function ownEpochSigma(own, period, epoch) {
  if (epoch === null || epoch === undefined || own.epoch === null || own.epoch === undefined) return null;
  const pshort = Math.min(period, own.period), dt = own.epoch - epoch;
  return Math.abs(dt - pyRound(dt / pshort) * pshort) / (Math.SQRT2 * P.TF1 * pshort ** P.TF2);
}

export function verdict(t, sus, period, epoch, ownExclude = null) {
  const own = t.own.filter((s) => s.id !== ownExclude && s.period && pyRound(s.period / period) === 1
    && Math.abs(s.period / period - 1) < 1e-3);
  const known = own.length ? ` (KIC ${t.kic} already lists ${own[0].id} at this period.)` : "";
  // "known signal" needs the transit time to match too; a period alone is only a lead
  const ownT = own.map((s) => [s, ownEpochSigma(s, period, epoch)]);
  const sameEvent = ownT.filter(([, x]) => x !== null && x < P.T_SIGMA).map(([s]) => s);
  const shifted = ownT.filter(([, x]) => x !== null && x >= P.T_SIGMA);
  const noEpoch = epoch === null || epoch === undefined;
  const src = sus.filter((s) => (s.direction === "source" || s.direction === "unknown") && s.plausible);
  if (src.length) {
    const s = src[0];
    if (epoch === null || epoch === undefined) {
      return ["insufficient evidence", `Period matches ${s.signal} on KIC ${s.kic} via ${s.mechanism}; an epoch is needed to confirm or rule it out.${known}`];
    }
    return ["contamination suspected", `Matches ${s.signal} on KIC ${s.kic} (${s.ratio} period, ${pyStr(s.psig)} / ${pyStr(s.tsig)} sigma) through ${s.mechanism}, ${pyRound(s.sep)}" away.${known}`];
  }
  if (!t.positions.length) {
    return ["insufficient evidence", "No detector positions are available for this target. The catalogue screen cannot rule out detector-mediated contamination."];
  }
  if (!t.positions || !t.positions.length) {
    return ["insufficient evidence", "No detector positions are available for this target. The catalogue screen cannot rule out detector-mediated contamination."];
  }
  if (sameEvent.length) return ["known signal", `No contaminating source found; KIC ${t.kic} already lists ${sameEvent[0].id} at this period and transit time.`];
  if (own.length && noEpoch) {
    return ["insufficient evidence", `Period matches ${own[0].id}, already catalogued on KIC ${t.kic}; an epoch is needed to tell whether this is the same event.`];
  }
  const note = shifted.length
    ? ` KIC ${t.kic} lists ${shifted[0][0].id} at this period, but the transit times differ by ${shifted[0][1].toFixed(1)} sigma (DR25 limit 5), so this is not that event.`
    : "";
  if (sus.length) {
    const s = sus[0];
    if (s.direction === "echo") return ["no known conflict detected", `This signal is deeper than its matches; it is the likely source of ${sus.length} echo(es), e.g. ${s.signal}.${note}`];
    return ["conflicting evidence", `Matches ${s.signal} on KIC ${s.kic} via ${s.mechanism}, but the depths make that source physically unlikely.${note}`];
  }
  if (epoch === null || epoch === undefined) {
    return ["no known conflict detected", "No catalogued signal on any star that can reach this one shares its period (period-only check; add an epoch to make it stricter)."];
  }
  return ["no known conflict detected", "No signal on any star that can reach this one matches its period and epoch." + note];
}

export function vet(db, { kic = null, period, epoch = null, depth = null, exclude = null, ra = null, dec = null, kepmag = null }) {
  if (!Number.isFinite(period) || period <= 0) throw new Error("period must be finite and greater than zero");
  if (depth !== null && (!Number.isFinite(depth) || depth <= 0)) throw new Error("depth must be finite and greater than zero");
  if (epoch !== null && !Number.isFinite(epoch)) throw new Error("epoch must be finite");
  const t = resolveTarget(db, { kic, ra, dec, kepmag });
  const sus = suspects(db, t, period, epoch, depth, exclude);
  const [v, why] = verdict(t, sus, period, epoch, exclude);
  return { kic, period, epoch, depth, target: { ra: t.ra, dec: t.dec, kepmag: t.kepmag, catalogued: t.catalogued, positions: t.positions },
    checked: { seasons: t.positions.map((q) => q.season).sort(), positions: t.catalogued ? "catalogued" : "estimated from neighbours",
      routes: ["sky", "reflection"].concat(t.positions.length ? ["detector column"] : []) },
    verdict: v, why, suspects: sus };
}

export function vetSignal(db, id) {
  const rows = run(db, Q.SIGNAL, { id });
  if (!rows.length) throw new Error(`No signal ${id}`);
  const r = rows[0];
  return { ...vet(db, { kic: r.kic, period: r.period, epoch: r.epoch, depth: r.depth, exclude: id }), signal: id };
}

export function family(db, kic, limitSources = 100) {
  const s0 = run(db, "MATCH (s:Star {kic:$kic}) RETURN s.kic AS kic, s.ra AS ra, s.dec AS dec, s.kepmag AS kepmag", { kic })[0];
  if (!s0) throw new Error(`KIC ${kic} is not in the graph`);
  const t = resolveTarget(db, { kic });
  const sources = run(db, Q.FAMILY_SOURCES, { kic }).slice(0, limitSources);
  const out = [], seen = new Set();
  for (const src of sources) {
    const epoch = P.NO_EPOCH_MATCH.some((x) => src.id.startsWith(x)) ? null : src.epoch;
    for (const r of run(db, Q.PATHWAYS, params(db, src.period, epoch, t))) {
      if (r.depth >= src.depth || seen.has(r.signal)) continue;
      seen.add(r.signal);
      const sep = skySep(s0.ra, s0.dec, r.ra, r.dec);
      const reach = Math.max(prfReach(s0.kepmag), prfReach(r.kepmag));
      out.push({ echo: r.signal, kic: r.kic, src: r.src, from: src.id, mechanism: mechanism(sep, reach, r.routes),
        sep: Math.round(sep * 10) / 10, period: r.period, depth: r.depth, ra: r.ra, dec: r.dec });
    }
  }
  out.sort((a, b) => a.mechanism.localeCompare(b.mechanism) || a.sep - b.sep);
  return { source_kic: kic, kepmag: s0.kepmag, ra: s0.ra, dec: s0.dec, sources, echoes: out, stars: new Set(out.map((e) => e.kic)).size };
}

export function detectorPath(db, kic, source) {
  const out = [];
  for (let season = 0; season < 4; season++) {
    const rows = run(db, Q.DETECTOR_PATH, { kic, source, season });
    if (rows.length) out.push({ season, ...rows[0] });
  }
  return out;
}
