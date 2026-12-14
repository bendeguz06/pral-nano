"""Every generated trace follows the AGENTS.md format and its stacks replay."""

import json
from pathlib import Path

import pytest

from core import ACTIONS, EMPTY, render, step

TRACES = sorted(Path(__file__).parent.glob("uniform_*.json"))


@pytest.mark.parametrize("path", TRACES, ids=lambda p: p.name)
def test_trace(path):
    trace = json.loads(path.read_text())
    nodes = trace["nodes"]
    assert trace["status"] in {"solved", "cutoff", "exhausted"}
    assert [n["id"] for n in nodes] == list(range(len(nodes)))
    assert nodes[0] == {"id": 0, "parent": None, "action": None, "p": 1.0, "stack": []}

    for event in trace["events"]:
        probs = event["probs"]
        assert sum(probs) == pytest.approx(1)
        assert event["mask"] == [p > 0 for p in probs]
        legal = [(a, p) for a, p in zip(ACTIONS, probs) if p]
        kids = [nodes[i] for i in event["children"]]
        assert all(k["parent"] == event["expand"] for k in kids)
        assert [(k["action"], k["p"]) for k in kids] == legal

    states = {0: EMPTY}  # parents always precede children
    for n in nodes[1:]:
        states[n["id"]] = step(states[n["parent"]], n["action"])
        assert [render(f) for f in states[n["id"]][0]] == n["stack"]

    proof = trace["proof"]
    assert (proof is not None) == (trace["status"] == "solved")
    if proof:
        ids = proof["node_ids"]
        assert ids[0] == 0 and [nodes[i]["parent"] for i in ids[1:]] == ids[:-1]
        assert [nodes[i]["action"] for i in ids[1:]] == proof["actions"]
        assert proof["verified"] is True
