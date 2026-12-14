"""Check the shared trace before connecting the UI to live search."""

import json
from pathlib import Path

import pytest


def test_search_fixture():
    fixture = Path(__file__).resolve().parents[2] / "fixtures/search_response.json"
    trace = json.loads(fixture.read_text())
    nodes = trace["nodes"]
    assert [node["id"] for node in nodes] == list(range(len(nodes)))
    assert nodes[0]["parent"] is None

    for event in trace["events"]:
        probs = event["probs"]
        assert sum(probs) == pytest.approx(1)
        assert all(0 <= p <= 1 for p in probs)
        assert event["mask"] == [p > 0 for p in probs]
        actions = ["Ax1", "Ax2", "Ax3", "MP"]
        legal = [(a, p) for a, p in zip(actions, probs, strict=True) if p]
        children = [nodes[i] for i in event["children"]]
        assert all(child["parent"] == event["expand"] for child in children)
        assert [(child["action"], child["p"]) for child in children] == legal

    assert trace["status"] == "solved"
    proof = trace["proof"]
    path = proof["node_ids"]
    assert path[0] == 0
    assert [nodes[i]["parent"] for i in path[1:]] == path[:-1]
    assert [nodes[i]["action"] for i in path[1:]] == proof["actions"]
