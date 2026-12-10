"""Cypher used by Phantom. Every verdict is produced by these queries over the committed graph."""

# Every star that can put light onto the target position, and the physical path that would carry it.
# Three routes: the sky (light spread, via the point index), a reflection through the optics (the mirrored
# point through the field centre), and the detector: the same module and season, at most 5 steps along NEXT.
PATHWAYS = """
CALL {
  MATCH (p:Star)
  WHERE point.distance(p.loc, point({longitude: $ra, latitude: $dec})) < $max_reach_m AND p.kic <> $kic
  WITH p, point.distance(p.loc, point({longitude: $ra, latitude: $dec})) / $m_per_arcsec AS sep
  WHERE sep < $reach_t
     OR sep < CASE WHEN p.kepmag > 0 THEN 55.0 * sqrt(10.0 ^ (-0.4 * p.kepmag + 6.0) + 1.0) ELSE 55.0 END
  RETURN p, 'sky' AS via, -1 AS season, 0 AS drow, 0 AS dcol, false AS xout
  UNION ALL
  MATCH (p:Star)
  WHERE point.withinBBox(p.loc, point({longitude: $mra - $refl_deg, latitude: $mdec - $refl_deg}),
                                point({longitude: $mra + $refl_deg, latitude: $mdec + $refl_deg}))
    AND p.kic <> $kic
  RETURN p, 'mirror' AS via, -1 AS season, 0 AS drow, 0 AS dcol, false AS xout
  UNION ALL
  UNWIND $positions AS pos
  MATCH (:Column {key: pos.key})-[:NEXT]-{0,5}(:Column)<-[b:IMAGED_ON {season: pos.season}]-(p:Star)
  WHERE p.kic <> $kic
  RETURN p, 'column' AS via, pos.season AS season, b.row - pos.row AS drow, b.col - pos.col AS dcol,
         pos.output <> b.output AS xout
}
WITH p, via, season, drow, dcol, xout
MATCH (p)-[:HAS_SIGNAL]->(ps:Signal)
WITH p, via, season, drow, dcol, xout, ps,
     CASE WHEN ps.period < $period THEN ps.period ELSE $period END AS pshort,
     CASE WHEN ps.period < $period THEN $period ELSE ps.period END AS plong
WHERE plong / pshort < $max_ratio
WITH p, via, season, drow, dcol, xout, ps, pshort, plong, round(plong / pshort) AS prat,
     CASE WHEN ps.period < $period THEN ps.epoch - $epoch ELSE $epoch - ps.epoch END AS dt
WITH p, via, season, drow, dcol, xout, ps, prat, pshort,
     abs(prat * pshort - plong) / ($pf1 * pshort ^ $pf2) AS psig,
     abs(dt - round(dt / pshort) * pshort) / (sqrt(2.0) * $tf1 * pshort ^ $tf2) AS tsig
WHERE psig < $p_sigma AND (tsig < $t_sigma OR $epoch IS NULL OR any(x IN $no_epoch WHERE ps.id STARTS WITH x))
RETURN p.kic AS kic, p.ra AS ra, p.dec AS dec, p.kepmag AS kepmag,
       ps.id AS signal, ps.src AS src, ps.period AS period, ps.epoch AS epoch, ps.depth AS depth,
       prat, psig, tsig,
       collect(DISTINCT {via: via, season: season, drow: drow, dcol: dcol, xout: xout}) AS routes
"""

TARGET = """
MATCH (t:Star {kic: $kic})
OPTIONAL MATCH (t)-[:HAS_SIGNAL]->(s:Signal)
WITH t, collect(s {.id, .src, .period, .epoch, .depth}) AS own
OPTIONAL MATCH (t)-[i:IMAGED_ON]->(c:Column)
RETURN t.kic AS kic, t.ra AS ra, t.dec AS dec, t.kepmag AS kepmag, own,
       collect({season: i.season, key: c.key, module: i.module, output: i.output, channel: i.channel,
                row: i.row, col: i.col}) AS positions
"""

SIGNAL = """
MATCH (t:Star)-[:HAS_SIGNAL]->(s:Signal {id: $id})
RETURN t.kic AS kic, s.period AS period, s.epoch AS epoch, s.depth AS depth, s.src AS src
"""

# The detector path behind one suspected route, for display: target -> column ... column <- source
DETECTOR_PATH = """
MATCH (t:Star {kic: $kic})-[a:IMAGED_ON {season: $season}]->(c1:Column)
MATCH (p:Star {kic: $source})-[b:IMAGED_ON {season: $season}]->(c2:Column)
MATCH path = (c1)-[:NEXT]-{0,5}(c2)
RETURN c1.key AS from_column, c2.key AS to_column, length(path) AS hops,
       a.row AS target_row, b.row AS source_row, a.output AS target_output, b.output AS source_output
ORDER BY hops LIMIT 1
"""

# Same-clock signals anywhere in the catalogue, with no route or geometry filter (for the evidence report's
# "checked and ruled out" list). Uses the period index; the window is set by the caller.
SAME_CLOCK = """
MATCH (p:Star)-[:HAS_SIGNAL]->(s:Signal)
WHERE s.period > $lo AND s.period < $hi AND p.kic <> $kic
RETURN p.kic AS kic, p.ra AS ra, p.dec AS dec, p.kepmag AS kepmag,
       s.id AS signal, s.src AS src, s.period AS period, s.epoch AS epoch, s.depth AS depth
ORDER BY s.id
"""

# A contamination family: every signal whose light could come from one source star
FAMILY_SOURCES = """
MATCH (p:Star {kic: $kic})-[:HAS_SIGNAL]->(ps:Signal)
RETURN ps.id AS id, ps.period AS period, ps.epoch AS epoch, ps.depth AS depth, ps.src AS src
ORDER BY ps.depth DESC
"""

# ---- Load statements: shared by the Python build and the browser loader (web/phantom.js) ----
SCHEMA = [
    "CREATE INDEX star_kic IF NOT EXISTS FOR (s:Star) ON (s.kic)",
    "CREATE INDEX col_key IF NOT EXISTS FOR (c:Column) ON (c.key)",
    "CREATE INDEX sig_id IF NOT EXISTS FOR (g:Signal) ON (g.id)",
    "CREATE INDEX sig_period IF NOT EXISTS FOR (g:Signal) ON (g.period)",
    "CREATE INDEX mod_id IF NOT EXISTS FOR (m:Module) ON (m.id)",
    "CREATE POINT INDEX star_loc IF NOT EXISTS FOR (s:Star) ON (s.loc)",
]
LOAD_MODULES = "UNWIND $rows AS r CREATE (:Module {id: r})"
LOAD_OUTPUTS = """UNWIND $rows AS r MATCH (m:Module {id: r.m})
CREATE (m)-[:HAS_OUTPUT]->(:Output {module: r.m, output: r.o})"""
LOAD_COLUMNS = "UNWIND $rows AS r CREATE (:Column {key: r.key, module: r.m, col: r.c})"
LOAD_NEXT = """UNWIND $rows AS r MATCH (a:Column {key: r.a}) MATCH (b:Column {key: r.b})
CREATE (a)-[:NEXT]->(b)"""
LOAD_STARS = """UNWIND $rows AS r CREATE (:Star {kic: r.kic, ra: r.ra, dec: r.dec, kepmag: r.kepmag,
                                  loc: point({longitude: r.ra, latitude: r.dec})})"""
LOAD_IMAGED = """UNWIND $rows AS r MATCH (s:Star {kic: r.kic}) MATCH (c:Column {key: r.key})
CREATE (s)-[:IMAGED_ON {season: r.season, module: r.module, channel: r.channel, output: r.output,
                        row: r.row, col: r.col}]->(c)"""
LOAD_SIGNALS = """UNWIND $rows AS r MATCH (s:Star {kic: r.kic})
CREATE (s)-[:HAS_SIGNAL]->(:Signal {id: r.id, src: r.src, period: r.period, epoch: r.epoch,
                                     duration: r.duration, depth: r.depth})"""
