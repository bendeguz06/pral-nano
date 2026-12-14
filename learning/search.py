"""Best-first proof search guided by a policy; returns the API response body."""

from __future__ import annotations

import heapq
import math

from core import ACTIONS, EMPTY, mask, render, solved, step, verify


def search(goal, policy, horizon: int = 7, budget: int = 256) -> dict:
    """Priority = summed log-probability of the path, ties by ascending id.
    Solved is checked on pop; all-false-mask nodes are skipped for free;
    budget counts expansions. Nodes are never merged."""
    states = [EMPTY]
    depth = [0]
    score = [0.0]
    nodes = [{"id": 0, "parent": None, "action": None, "p": 1.0, "stack": []}]
    events = []
    frontier = [(-0.0, 0)]
    status, found = "exhausted", None

    while frontier:
        _, nid = heapq.heappop(frontier)
        state = states[nid]
        if solved(state, goal):
            status, found = "solved", nid
            break
        remaining = horizon - depth[nid]
        m = mask(state, remaining)
        if not any(m):
            continue
        if len(events) >= budget:
            status = "cutoff"
            break
        probs = policy.probs(state[0], goal, remaining, m)
        children = []
        for action, legal, p in zip(ACTIONS, m, probs):
            if not legal:
                continue
            cid = len(nodes)
            child = step(state, action)
            states.append(child)
            depth.append(depth[nid] + 1)
            score.append(score[nid] + (math.log(p) if p > 0 else -math.inf))
            nodes.append(
                {"id": cid, "parent": nid, "action": action, "p": p, "stack": [render(f) for f in child[0]]}
            )
            heapq.heappush(frontier, (-score[cid], cid))
            children.append(cid)
        events.append({"expand": nid, "mask": m, "probs": [p if legal else 0.0 for p, legal in zip(probs, m)], "children": children})

    proof = None
    if found is not None:
        path = [found]
        while nodes[path[-1]]["parent"] is not None:
            path.append(nodes[path[-1]]["parent"])
        path.reverse()
        actions = [nodes[i]["action"] for i in path[1:]]
        proof = {"node_ids": path, "actions": actions, "verified": verify(goal, actions)}
    return {"status": status, "nodes": nodes, "events": events, "proof": proof}
