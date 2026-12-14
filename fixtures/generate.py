"""Generate realistic uniform-policy traces for building the viewer.

Fixture data only: the real search lives in learning/. Follows the AGENTS.md
search rules and trace format. Run: .venv/bin/python fixtures/generate.py
"""

import heapq
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from core import ACTIONS, EMPTY, mask, parse, render, solved, step, verify  # noqa: E402


def uniform_search(goal, horizon, budget):
    nodes = [{"id": 0, "parent": None, "action": None, "p": 1.0, "stack": []}]
    states, depth, logp = [EMPTY], [0], [0.0]
    events, frontier, status, found = [], [(0.0, 0)], "exhausted", None
    while frontier:
        _, i = heapq.heappop(frontier)
        if solved(states[i], goal):
            status, found = "solved", i
            break
        m = mask(states[i], horizon - depth[i])
        if not any(m):
            continue  # terminal: free
        if len(events) == budget:
            status = "cutoff"
            break
        p = 1 / sum(m)
        probs = [p if ok else 0.0 for ok in m]
        children = []
        for a, ok in zip(ACTIONS, m):
            if not ok:
                continue
            j = len(nodes)
            s = step(states[i], a)
            nodes.append({"id": j, "parent": i, "action": a, "p": p, "stack": [render(f) for f in s[0]]})
            states.append(s)
            depth.append(depth[i] + 1)
            logp.append(logp[i] + math.log(p))
            heapq.heappush(frontier, (-logp[j], j))
            children.append(j)
        events.append({"expand": i, "mask": m, "probs": probs, "children": children})
    proof = None
    if found is not None:
        path = [found]
        while nodes[path[-1]]["parent"] is not None:
            path.append(nodes[path[-1]]["parent"])
        path.reverse()
        actions = [nodes[k]["action"] for k in path[1:]]
        proof = {"node_ids": path, "actions": actions, "verified": verify(goal, actions)}
    return {"status": status, "nodes": nodes, "events": events, "proof": proof}


if __name__ == "__main__":
    goal = parse("P -> P")
    for name, budget in [("uniform_cutoff_p_implies_p.json", 256), ("uniform_solved_p_implies_p.json", 400)]:
        trace = uniform_search(goal, horizon=7, budget=budget)
        (ROOT / "fixtures" / name).write_text(json.dumps(trace, separators=(",", ":")) + "\n")
        proof = trace["proof"]
        print(f"{name}: {trace['status']}, {len(trace['events'])} expansions, {len(trace['nodes'])} nodes,"
              f" proof={proof and proof['actions']}, verified={proof and proof['verified']}")
