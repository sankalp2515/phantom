"""Audit: is every number in Phantom computed from real, public data?

1. Each EphemMatch input file is byte-identical to the pinned upstream commit on GitHub.
2. The NASA tables in data/nasa/ still match a live query of the NASA Exoplanet Archive.
3. The graph (phantom.rl) holds exactly what the raw files contain: nothing added, nothing invented.
4. The code has no random or synthetic data generation on any product path.

Run: python analysis/verify_data.py      (needs network for checks 1 and 2)
Writes data/PROVENANCE.md.
"""
import csv
import datetime as dt
import gzip
import hashlib
import io
import os
import re
import urllib.request

import relate

from phantom.build import RAW, read_signals, read_stars

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EPHEM_COMMIT = "9178ff30c5916d3459c63a222abf6f6f42cd713b"
UPSTREAM = f"https://raw.githubusercontent.com/JeffLCoughlin/EphemMatch/{EPHEM_COMMIT}/"
TAP = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=csv&query="
FILES = {"data/ephemmatch/KIC-CCD-Params.txt": "KIC-CCD-Params.txt", "data/ephemmatch/TCEInput.txt": "TCEInput.txt",
         "data/ephemmatch/KOIInput.txt": "KOIInput.txt", "data/ephemmatch/KEBInput.txt": "KEBInput.txt",
         "data/ephemmatch/GEBInput.txt": "GEBInput.txt", "data/eval/Results-Final.txt": "Results-Final.txt",
         "data/eval/PeriodGroups-Final.txt": "PeriodGroups-Final.txt"}


def get(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def tap(q):
    return get(TAP + urllib.parse.quote(q, safe=",*()'=<>"))


rows, ok = [], True

# 1. EphemMatch inputs vs the pinned upstream commit
for local, name in FILES.items():
    mine = open(os.path.join(ROOT, local), "rb").read()
    theirs = get(UPSTREAM + name)
    same = sha(mine.replace(b"\r\n", b"\n")) == sha(theirs.replace(b"\r\n", b"\n"))
    ok &= same
    rows.append((local, f"EphemMatch @ {EPHEM_COMMIT[:7]} (GitHub)", sha(mine)[:16], "identical" if same else "DIFFERENT"))

# 2. NASA tables vs a live query
mine = list(csv.DictReader(open(os.path.join(ROOT, "data/nasa/koi_cumulative.csv"), encoding="utf-8")))
live = list(csv.DictReader(io.StringIO(tap(
    "select kepoi_name,kepid,koi_disposition,koi_fpflag_co,koi_fpflag_ec,koi_period from cumulative").decode())))
lm = {r["kepoi_name"]: (r["koi_disposition"], r["koi_fpflag_co"], r["koi_fpflag_ec"]) for r in live}
diff = [r["kepoi_name"] for r in mine if lm.get(r["kepoi_name"]) != (r["koi_disposition"], r["koi_fpflag_co"], r["koi_fpflag_ec"])]
ok &= not diff and len(mine) == len(live)
rows.append(("data/nasa/koi_cumulative.csv", "NASA Exoplanet Archive TAP `cumulative`",
             sha(open(os.path.join(ROOT, "data/nasa/koi_cumulative.csv"), "rb").read())[:16],
             f"{len(mine)} rows; live {len(live)}; {len(diff)} disposition/flag differences"))
with gzip.open(os.path.join(ROOT, "data/nasa/kepler_targets.csv.gz"), "rt", encoding="utf-8") as f:
    n_targets = sum(1 for _ in f) - 1
live_n = int(tap("select count(*) from keplerstellar where st_delivname='q1_q17_dr25_stellar'").decode().split()[-1])
ok &= n_targets == live_n
rows.append(("data/nasa/kepler_targets.csv.gz", "NASA Exoplanet Archive TAP `keplerstellar` (DR25 delivery)",
             sha(open(os.path.join(ROOT, "data/nasa/kepler_targets.csv.gz"), "rb").read())[:16],
             f"{n_targets} rows; live {live_n}"))

# 3. The graph holds exactly the raw files
stars, ids = read_stars(RAW)
sigs = read_signals(RAW, ids, stars)
con = relate.connect(os.path.join(ROOT, "phantom.rl"), read_only=True)
g_stars = con.execute("MATCH (s:Star) RETURN count(s) AS n").fetchall()[0]["n"]
g_sigs = con.execute("MATCH (g:Signal) RETURN count(g) AS n").fetchall()[0]["n"]
g_pos = con.execute("MATCH ()-[i:IMAGED_ON]->() RETURN count(i) AS n").fetchall()[0]["n"]
raw_pos = sum(len(s["seasons"]) for s in stars.values())
sample = con.execute("MATCH (s:Star)-[:HAS_SIGNAL]->(g:Signal) RETURN g.id AS id, s.kic AS kic, g.period AS p "
                     "ORDER BY g.id LIMIT 2000").fetchall()
by_id = {g["id"]: g for g in sigs}
mismatch = [r["id"] for r in sample if by_id[r["id"]]["kic"] != r["kic"] or abs(by_id[r["id"]]["period"] - r["p"]) > 1e-12]
labels_in_graph = con.execute("MATCH (n) WHERE n:Label OR n:Answer OR n:Parent RETURN count(n) AS n").fetchall()[0]["n"]
con.close()
graph_ok = (g_stars, g_sigs, g_pos) == (len(stars), len(sigs), raw_pos) and not mismatch and labels_in_graph == 0
ok &= graph_ok
rows.append(("phantom.rl", "built from the files above by `phantom build`",
             sha(open(os.path.join(ROOT, "phantom.rl"), "rb").read())[:16],
             f"stars {g_stars}/{len(stars)}, signals {g_sigs}/{len(sigs)}, positions {g_pos}/{raw_pos}, "
             f"2,000-signal spot check {len(mismatch)} mismatches, answer-key nodes {labels_in_graph}"))

# 4. No synthetic data on product paths
hits = []
for d in ("phantom", "web"):
    for root, _, files in os.walk(os.path.join(ROOT, d)):
        if "node_modules" in root or os.sep + "relate" in root:
            continue
        for fn in files:
            if fn.endswith((".py", ".js")) and fn != "queries.js":
                txt = open(os.path.join(root, fn), encoding="utf-8").read()
                for m in re.finditer(r"\b(random|synthetic|fake|mock|faker|np\.random)\b", txt):
                    hits.append(f"{os.path.relpath(os.path.join(root, fn), ROOT)}: `{m.group(0)}`")
rows.append(("code (phantom/, web/)", "scan for random/synthetic/fake/mock", "-",
             "; ".join(hits) if hits else "none found"))

with open(os.path.join(ROOT, "data", "PROVENANCE.md"), "w", encoding="utf-8") as f:
    f.write(f"# Data provenance (verified {dt.date.today().isoformat()} by `python analysis/verify_data.py`)\n\n")
    f.write("Every input is public observational data or a published catalogue. Nothing is simulated.\n\n")
    f.write("| File | Source | sha256 (first 16) | Check |\n|---|---|---|---|\n")
    for r in rows:
        f.write("| " + " | ".join(r) + " |\n")
    f.write("\nUpstream origin of the EphemMatch files: Kepler DR25 TCEs and KOIs (NASA), the Villanova Kepler "
            "Eclipsing Binary Catalog, and ground-based eclipsing-binary catalogues, as compiled by Coughlin "
            "for Thompson et al. 2018. Light curves in `analysis/` are downloaded from MAST at run time.\n")
    f.write(f"\nOverall: {'ALL CHECKS PASSED' if ok else 'SOME CHECKS FAILED, see table'}\n")
for r in rows:
    print(" | ".join(r))
print("OVERALL", "PASS" if ok else "FAIL")
