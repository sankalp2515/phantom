"""Run the pre-registered agent A/B (see PREREG.md): the same Claude agent, the same question, two tool sets.

  A  graph:  Phantom's read-only MCP tools on phantom.rl (all six; no built-in tools, no web)
  B  web:    WebSearch and WebFetch, no Phantom

Each run is a fresh `claude -p` session in an empty working folder (no repo files, so no answer key on disk), with
--strict-mcp-config. Transcripts go to runs/<arm>/<signal>.jsonl; the scored table to results.json and results.md.

  python eval/agent_ab/run.py            # both arms, 4 sessions at a time
  python eval/agent_ab/run.py --score    # re-score the saved transcripts only
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
TASKS = json.load(open(os.path.join(HERE, "tasks.json")))
PROMPT = ("Kepler threshold-crossing event {signal} on KIC {kic} (period {period_d} days) is a suspected false positive: "
          "its dip may be light from another star. Identify the Kepler star (KIC number) whose light most likely caused it. "
          "End your answer with exactly one line: SOURCE: KIC <number>, or SOURCE: UNKNOWN if you cannot tell.")
MAX_TURNS = 20


def mcp_config(path: str, arm: str = "graph") -> None:
    if arm != "graph":
        json.dump({"mcpServers": {}}, open(path, "w")); return
    cfg = {"mcpServers": {"phantom": {
        "command": sys.executable, "args": ["-m", "phantom.mcp_server"],
        "env": {"PHANTOM_DB": os.path.join(ROOT, "phantom.rl"), "PYTHONPATH": ROOT}}}}
    json.dump(cfg, open(path, "w"))


ARMS = {   # each arm gets its own MCP config: the web arm's is empty, so it never sees Phantom
    "graph": ["--tools", "", "--allowedTools", "mcp__phantom"],
    "web": ["--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch"],
}


def run_one(arm: str, task: dict, cfg: str, workdir: str) -> str:
    out = os.path.join(HERE, "runs", arm, task["signal"] + ".jsonl")
    if os.path.exists(out) and os.path.getsize(out) > 0:
        return out
    os.makedirs(os.path.dirname(out), exist_ok=True)
    cmd = ["claude", "-p", PROMPT.format(**task), "--output-format", "stream-json", "--verbose",
           "--max-turns", str(MAX_TURNS), "--no-session-persistence", "--mcp-config", cfg, "--strict-mcp-config", *ARMS[arm]]
    with open(out, "w", encoding="utf-8") as fh:
        subprocess.run(cmd, cwd=workdir, stdin=subprocess.DEVNULL, stdout=fh, stderr=subprocess.STDOUT, timeout=900,
                       shell=(os.name == "nt"))
    return out


def parse(path: str) -> dict:
    text, calls, res = "", [], {}
    for line in open(path, encoding="utf-8", errors="ignore"):
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("type") == "assistant":
            for c in m["message"]["content"]:
                if c.get("type") == "text":
                    text = c["text"]
                elif c.get("type") == "tool_use":
                    calls.append(c["name"])
        elif m.get("type") == "result":
            res = m
            text = m.get("result") or text
    hit = re.findall(r"SOURCE:\s*(?:KIC\s*)?(\d+|UNKNOWN)", text or "", re.I)
    ans = hit[-1].upper() if hit else None
    return {"answer": None if ans in (None, "UNKNOWN") else int(ans), "said_unknown": ans == "UNKNOWN",
            "tool_calls": len([c for c in calls if c != "ToolSearch"]), "tools": sorted(set(calls)),
            "seconds": round((res.get("duration_ms") or 0) / 1000, 1), "cost_usd": res.get("total_cost_usd"),
            "error": bool(res.get("is_error")) or not res, "model": None}


def score() -> dict:
    rows = []
    for t in TASKS:
        row = {k: t[k] for k in ("signal", "kic", "mechanism", "sep_arcsec", "answer_kic")}
        for arm in ARMS:
            p = os.path.join(HERE, "runs", arm, t["signal"] + ".jsonl")
            r = parse(p) if os.path.exists(p) else {"answer": None, "error": True}
            r["correct"] = r.get("answer") == t["answer_kic"]
            row[arm] = r
        rows.append(row)
    summary = {}
    for arm in ARMS:
        rs = [r[arm] for r in rows]
        by = {}
        for mech in ("Direct-PRF", "Col-Anomaly", "Cross-Talk"):
            sub = [r[arm] for r in rows if r["mechanism"] == mech]
            by[mech] = f"{sum(x['correct'] for x in sub)}/{len(sub)}"
        wrong = [x for x in rs if x.get("answer") is not None and not x["correct"]]
        summary[arm] = {"correct": sum(x["correct"] for x in rs), "n": len(rs), "by_mechanism": by,
                        "wrong_named": len(wrong), "unknown": sum(bool(x.get("said_unknown")) for x in rs),
                        "errors": sum(bool(x.get("error")) for x in rs),
                        "median_seconds": sorted(x.get("seconds") or 0 for x in rs)[len(rs) // 2],
                        "total_cost_usd": round(sum(x.get("cost_usd") or 0 for x in rs), 2),
                        "mean_tool_calls": round(sum(x.get("tool_calls") or 0 for x in rs) / len(rs), 1)}
    doc = {"prompt": PROMPT, "arms": {k: " ".join(v) for k, v in ARMS.items()}, "summary": summary, "rows": rows}
    json.dump(doc, open(os.path.join(HERE, "results.json"), "w"), indent=1)
    md = ["| Arm | Correct source | Direct-PRF | Col-Anomaly | Cross-Talk | Wrong star named | Said unknown | Median time | Cost |",
          "|---|---|---|---|---|---|---|---|---|"]
    for arm, s in summary.items():
        b = s["by_mechanism"]
        md.append(f"| {arm} | **{s['correct']}/{s['n']}** | {b['Direct-PRF']} | {b['Col-Anomaly']} | {b['Cross-Talk']} | "
                  f"{s['wrong_named']} | {s['unknown']} | {s['median_seconds']} s | ${s['total_cost_usd']} |")
    md.append("")
    md.append("| Signal | Route | Separation | Published source | graph | web |")
    md.append("|---|---|---|---|---|---|")
    for r in rows:
        f = lambda x: ("✓ " if x["correct"] else "✗ ") + (f"KIC {x['answer']}" if x.get("answer") else "unknown")  # noqa: E731
        md.append(f"| {r['signal']} | {r['mechanism']} | {r['sep_arcsec']:g}″ | KIC {r['answer_kic']} | {f(r['graph'])} | {f(r['web'])} |")
    open(os.path.join(HERE, "results.md"), "w", encoding="utf-8").write("\n".join(md) + "\n")
    return summary


def main():
    if "--score" not in sys.argv:
        work = tempfile.mkdtemp(prefix="phantom-ab-")       # empty: the agent sees no repo files
        cfgs = {}
        for arm in ARMS:
            cfgs[arm] = os.path.join(tempfile.mkdtemp(prefix=f"phantom-ab-{arm}-"), "mcp.json")
            mcp_config(cfgs[arm], arm)
        jobs = [(arm, t) for t in TASKS for arm in ARMS]
        with cf.ThreadPoolExecutor(4) as ex:
            for f in cf.as_completed([ex.submit(run_one, a, t, cfgs[a], work) for a, t in jobs]):
                print("done", f.result())
    print(json.dumps(score(), indent=1))


if __name__ == "__main__":
    main()
