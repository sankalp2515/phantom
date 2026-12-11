"""Draw the A/B tasks: held-out DR25 contaminated signals with an identified parent (flag 0), fixed seed.

Stratified so the routes a sky search cannot see are represented: 10 Direct-PRF, 8 Col-Anomaly, 2 Cross-Talk.
Reflection is left out: both of its flag 0 rows are the KIC 11911580 pair, the 41,461" optics example on the site. The signals shown in the
docs and on the site (002711606-01, KOI-3132.01 and its neighbour, and the 41,461" optics example) are excluded. Writes eval/agent_ab/tasks.json.
"""
import json, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, ROOT)
import relate  # noqa: E402

SEED, PLAN = 20261212, {"Direct-PRF": 10, "Col-Anomaly": 8, "Cross-Talk": 2}
SHOWN_KIC = {"002711606", "009541295", "011911580"}
SHOWN = {"002711606-01", "009541295-01", "KOI-3132.01", "011911580-02"}  # the last is the 41,461" optics example on the site

def main():
    rows = [l.split() for l in open(os.path.join(ROOT, "data/eval/Results-Final.txt")) if l.strip() and not l.startswith("#")]
    rng = random.Random(SEED); tasks = []
    con = relate.connect(os.path.join(ROOT, "phantom.rl"), read_only=True)
    for mech, n in PLAN.items():
        pool = sorted((r for r in rows if r[11] == mech and r[12] == "0" and r[0] not in SHOWN and r[1] not in SHOWN_KIC), key=lambda r: r[0])
        for r in rng.sample(pool, n):
            sig = con.execute("MATCH (s:Signal {id: $id}) RETURN s.period AS p", {"id": r[0]}).fetchall()
            tasks.append({"signal": r[0], "kic": int(r[1]), "period_d": round(dict(sig[0])["p"], 6),
                          "answer_kic": int(r[3]), "mechanism": mech, "sep_arcsec": float(r[5])})
    json.dump(tasks, open(os.path.join(HERE, "tasks.json"), "w"), indent=1)
    print(len(tasks), "tasks")

if __name__ == "__main__":
    main()
