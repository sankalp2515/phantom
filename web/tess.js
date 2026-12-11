// Phantom for TESS in the browser: the same store, the same Cypher and the same verdict rules as phantom/tess.py.
// The Cypher text and constants come from data/tess.json.gz (written by tess.export_web()), so the two cannot drift;
// this file only loads the rows and ports _row() and verdict(). Text is formatted the way Python formats floats,
// so the explanation is character-for-character the CLI's (tests/test_tess_parity.py).

export function run(db, cypher, params) {
  const env = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null));
  if (env.error) throw new Error(typeof env.error === "string" ? env.error : JSON.stringify(env.error));
  return env.rows;
}

export function loadTess(db, doc, onProgress = () => {}) {
  for (const s of doc.schema) run(db, s);
  const batch = (cypher, rows, label, n = 5000) => {
    for (let i = 0; i < rows.length; i += n) {
      run(db, cypher, { rows: rows.slice(i, i + n) });
      onProgress(label, Math.min(i + n, rows.length), rows.length);
    }
  };
  batch(doc.load_stars, doc.stars, "TESS stars");
  batch(doc.load_signals, doc.signals, "TESS signals");
}

// ---- Python's float formatting: repr for {x}, round-half-even on exact ties for :.Nf and round()
export function pyFixed(x, d) {
  const y = x * 10 ** d;
  if (Number.isFinite(y) && Math.abs(y - Math.trunc(y)) === 0.5) {   // an exact tie: Python rounds to even
    const lo = Math.trunc(y), even = lo % 2 === 0 ? lo : lo + Math.sign(y);
    return (even / 10 ** d).toFixed(d);
  }
  return x.toFixed(d);
}
export const pyRound = (x, d) => Number(pyFixed(x, d));
export function pyStr(x) {
  if (x === null || x === undefined) return "None";
  if (typeof x !== "number") return String(x);
  if (Number.isInteger(x) && Math.abs(x) < 1e16) return x.toFixed(1);
  const s = String(x);
  // JS writes 1e-7 where Python writes 1e-07
  return s.replace(/e([+-])(\d)$/, "e$10$2");
}

const neededDepth = (depth, targetMag, sourceMag) =>
  (!depth || !targetMag || !sourceMag) ? null : depth * (1 + 10 ** (-0.4 * (targetMag - sourceMag)));

function row(C, r, depth, tmag) {
  const same = r.sep < C.SAME_STAR;
  const need = same ? null : neededDepth(depth, tmag, r.mag);
  const plausible = same || need === null ? true : need < 1.0 && (r.src !== "GaiaEB" || need <= 1.5 * r.depth);
  return {
    star: r.star, tic: r.tic, gaia: r.gaia, signal: r.signal, src: r.src,
    sep: pyRound(r.sep, 1), mag: r.mag ? pyRound(r.mag, 2) : null, band: r.band,
    period: r.period, depth: r.depth, disposition: r.disposition, comment: r.comment,
    ratio: Math.trunc(r.prat), psig: pyRound(r.psig, 2),
    tsig: r.tsig === null ? null : pyRound(r.tsig, 2),
    resid_h: r.resid_h === null ? null : pyRound(r.resid_h, 2),
    terr_h: r.terr_h === null ? null : pyRound(r.terr_h, 2), cycles: r.cycles,
    same_star: same, needed_depth: need === null ? null : pyRound(need, 4), plausible,
    ra: r.ra, dec: r.dec,
  };
}

function ratioWords(period, other) {
  const n = pyRound(Math.max(period, other) / Math.min(period, other), 0);
  if (n === 1) return "the same period";
  return n === 2 ? `${period < other ? "half" : "twice"} its period` : `a 1:${n} period ratio`;
}
const hostNeeded = (res, m) => (m.depth && m.mag && res.tmag ? neededDepth(m.depth, m.mag, res.tmag) : null);

export function verdict(res) {
  const m = res.matches;
  const timed = m.filter((x) => x.tsig !== null);
  const ebHere = timed.filter((x) => x.same_star && x.src === "GaiaEB");
  const twins = timed.filter((x) => x.src === "TOI");
  const gaiaAll = timed.filter((x) => !x.same_star && x.src === "GaiaEB" && x.plausible);
  const gaia = gaiaAll.filter((x) => x.ratio === 1 || (x.ratio === 2 && x.period > res.period));
  const alias = gaiaAll.filter((x) => !gaia.includes(x));
  const forced = twins.filter((x) => !x.same_star && x.plausible && (hostNeeded(res, x) || 0) >= 1.0);
  const src = gaia.concat(forced);
  const leads = m.filter((x) => x.tsig === null && !x.same_star && x.plausible);
  if (src.length) {
    const s = src[0];
    const what = s.src === "GaiaEB" ? "a Gaia DR3 eclipsing binary" : `${s.signal} (${s.disposition || "no disposition"})`;
    const need = s.needed_depth ? ` It would need a ${pyFixed(100 * s.needed_depth, 0)}% eclipse on its own` : "";
    const own = s.src === "GaiaEB" ? `; its measured eclipse is ${pyFixed(100 * s.depth, 0)}%`
      : "; the target could not produce the neighbour's dip itself";
    const why = `${s.star}, ${what} ${pyFixed(s.sep, 0)}" away` + (s.sep < 21 ? ' (closer than one 21" TESS pixel)' : "")
      + `, runs on ${ratioWords(res.period, s.period)} (${pyStr(s.psig)} sigma) and eclipses at this transit `
      + `time (${pyStr(s.resid_h)} h off, ${pyStr(s.tsig)} sigma over ${Math.trunc(s.cycles)} cycles).${need}${own}.`;
    const nxt = `Before follow-up, check ${s.star} for the eclipse: ground-based photometry that resolves it from the `
      + "target at the predicted times, or the TESS pixels for a centroid shift toward it.";
    return ["contamination suspected", why, nxt];
  }
  if (alias.length) {
    const s = alias[0];
    return ["insufficient evidence",
      `${s.star}, a Gaia DR3 eclipsing binary ${pyFixed(s.sep, 0)}" away, matches this transit time but only at `
      + `${ratioWords(res.period, s.period)} (${pyStr(s.psig)} sigma). A binary in the aperture would show `
      + "every eclipse, so this needs a period alias in one catalogue to be the same signal.",
      `Fold the TESS light curve on ${pyFixed(s.period, 5)} d and look for the other eclipses.`];
  }
  if (ebHere.length) {
    const s = ebHere[0];
    return ["eclipsing binary at this position",
      `Gaia DR3 lists an eclipsing binary at the target's position (${pyFixed(s.sep, 1)}") with `
      + `${ratioWords(res.period, s.period)} and matching eclipse times (${pyStr(s.resid_h)} h off). `
      + "The dip is most likely a stellar eclipse, not a planet.",
      "Check for odd-even depth differences and a secondary eclipse in the TESS light curve."];
  }
  if (twins.length) {
    const s = twins[0];
    const where = s.same_star ? "the same star in the catalogue" : "a neighbouring star";
    return ["same signal as another TOI",
      `${s.signal} on ${s.star}, ${pyFixed(s.sep, 1)}" away (${where}), has the same period and transit time `
      + `(${pyStr(s.psig)} / ${pyStr(s.tsig)} sigma); TFOPWG disposition there: ${s.disposition || "none"}. `
      + "The catalogue does not say which star hosts the eclipse (TFOPWG often keeps the brighter star's entry).",
      "Treat the two TOIs as one signal. Resolve the host: centroid or ground-based photometry of both "
      + `${res.toi || "the target"} and ${s.star}.`];
  }
  if (leads.length) {
    const s = leads[0];
    const what = s.src === "GaiaEB" ? "a Gaia DR3 eclipsing binary" : s.signal;
    return ["insufficient evidence",
      `${s.star}, ${what} ${pyFixed(s.sep, 0)}" away, runs on ${ratioWords(res.period, s.period)} `
      + `(${pyStr(s.psig)} sigma), but ` + (res.epoch === null ? "no transit time was given" : "its catalogue entry has no eclipse time")
      + ", so the timing cannot be checked.",
      "Check the timing: fold the TESS light curve on the binary's period, or supply the epoch."];
  }
  const near = timed.filter((x) => !x.same_star);
  if (near.length) {
    const s = near[0];
    return ["conflicting evidence",
      `${s.signal} ${pyFixed(s.sep, 0)}" away shares the clock, but at its brightness it cannot make this dip `
      + `(it would need a ${pyFixed(100 * (s.needed_depth || 0), 0)}% eclipse).`, ""];
  }
  return ["no known conflict detected",
    "No TOI or Gaia DR3 eclipsing binary within 3' shares this period and transit time. Phantom only checks "
    + "catalogued signals; an uncatalogued binary is still possible.", ""];
}

const bjdNow = () => Date.now() / 86400000 + 2440587.5;
export function nextTransits(period, epoch, n = 3, after = bjdNow()) {
  const k = Math.ceil((after - epoch) / period);
  return Array.from({ length: n }, (_, i) => pyRound(epoch + (k + i) * period, 4));
}

export function vetTess(db, doc, { period, epoch = null, depth = null, ra = null, dec = null, tmag = null,
  eperiod = null, eepoch = null, duration = null, exclude = "", ownStar = "" }) {
  const C = doc.constants;
  if (!period || period <= 0 || !Number.isFinite(period)) throw new Error("period must be finite and greater than zero");
  if (ra === null || dec === null) throw new Error("give ra and dec (degrees), or a TOI id");
  const p = { ra: +ra, dec: +dec, period: +period, epoch, eperiod: eperiod || 1e-5 * period, eepoch: eepoch || 2e-3,
    half_duration: (duration || 0) / 2, exclude, radius_m: C.RADIUS * C.M_PER_ARCSEC, m_per_arcsec: C.M_PER_ARCSEC,
    max_ratio: C.MAX_RATIO, p_sigma: C.P_SIGMA, t_sigma: C.T_SIGMA, p_floor: C.P_FLOOR, t_floor: C.T_FLOOR };
  const rows = run(db, doc.neighbours, p);
  const matches = rows.filter((r) => r.star !== ownStar || r.src === "GaiaEB").map((r) => row(C, r, depth, tmag));
  const key = (x) => [x.plausible ? 0 : 1, x.same_star ? 1 : 0, (x.tsig || 0) + x.psig];
  matches.sort((a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i]; return 0; });
  const res = { period, epoch, depth, ra, dec, tmag, matches,
    checked: { radius_arcsec: C.RADIUS, catalogues: ["ExoFOP TOI", "Gaia DR3 eclipsing binaries"] } };
  [res.verdict, res.why, res.next_check] = verdict(res);
  if (epoch !== null && res.verdict === "contamination suspected") res.next_transits_bjd = nextTransits(period, epoch);
  return res;
}

export function normaliseToi(toi) {
  let tid = String(toi).trim().toUpperCase().replace("TOI ", "TOI-");
  tid = tid.startsWith("TOI-") ? tid : "TOI-" + tid;
  return tid.includes(".") ? tid : tid + ".01";  // a bare host number means its first candidate, as ExoFOP lists it
}

export function vetToi(db, doc, toi) {
  const tid = normaliseToi(toi);
  const rows = run(db, doc.toi_lookup, { id: tid });
  if (!rows.length) throw new Error(`No ${tid} in the TESS graph. Give a TOI as listed on ExoFOP, such as 3063.01 or TOI-3063.01 (the graph holds 8,074 TOIs with a period and transit time, as of 10 Dec 2026)`);
  const t = rows[0];
  const res = vetTess(db, doc, { period: t.period, epoch: t.epoch, depth: t.depth || null, ra: t.ra, dec: t.dec,
    tmag: t.mag, eperiod: t.eperiod, eepoch: t.eepoch, duration: t.duration, exclude: tid, ownStar: t.star });
  Object.assign(res, { toi: tid, tic: t.tic, disposition: t.disposition, comment: t.comment, star: t.star });
  return res;
}

// Every star within the search radius, for the map around the target (not part of the verdict).
export const AROUND = `
MATCH (p:Star) WHERE point.distance(p.loc, point({longitude: $ra, latitude: $dec})) < $radius_m
OPTIONAL MATCH (p)-[:HAS_SIGNAL]->(s:Signal)
RETURN p.id AS star, p.ra AS ra, p.dec AS dec, p.mag AS mag, p.band AS band, count(s) AS nsig,
       collect(s.src) AS srcs`;
