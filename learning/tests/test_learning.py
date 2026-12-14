"""Tokenizer, policies, search invariants, relabelling and a tiny training run."""

import json
import random
from pathlib import Path

import pytest
import torch

from core import ACTIONS, EMPTY, mask, parse, step
from learning import load_policy
from learning.model import ModelConfig, PolicyNet
from learning.policy import ModelPolicy, save_checkpoint
from learning.search import search
from learning.tokenizer import INDEX, MAX_LEN, encode
from learning.training import key, random_rollouts, relabel, train

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def untrained():
    torch.manual_seed(0)
    return ModelPolicy(PolicyNet(ModelConfig()))


def test_encode_frames_observe_with_cls_and_remaining():
    goal = parse("P -> Q")
    ids, segs = encode((parse("A"),), goal, 3)
    assert ids[0] == INDEX["CLS"] and ids[-1] == INDEX["R3"]
    assert segs[0] == 0 and segs[-1] == 2 and segs[ids.index(INDEX["GOAL"])] == 1


def test_encode_rejects_oversize_input():
    with pytest.raises(ValueError):
        encode((), parse("~" * MAX_LEN + "P"), 1)


@pytest.mark.parametrize("name,budget", [("uniform_solved_p_implies_p.json", 1000), ("uniform_cutoff_p_implies_p.json", 256)])
def test_uniform_search_reproduces_fixture(name, budget):
    fx = json.loads((FIXTURES / name).read_text())
    out = search(parse("P -> P"), load_policy(None), 7, budget)
    for k in ("status", "nodes", "events", "proof"):
        assert out[k] == fx[k]


def test_model_probs_are_masked_distribution():
    pol = untrained()
    state = step(step(EMPTY, "Ax1"), "Ax1")
    m = mask(state, 1)
    assert m == [False, False, False, True]
    assert pol.probs(state[0], parse("P"), 1, m) == [0.0, 0.0, 0.0, 1.0]
    m = mask(EMPTY, 7)
    p = pol.probs((), parse("P -> P"), 7, m)
    assert sum(p) == pytest.approx(1) and p[3] == 0.0


def test_search_edges_match_parent_distribution_and_replay():
    out = search(parse("P -> (Q -> Q)"), untrained(), 7, 40)
    nodes = out["nodes"]
    for ev in out["events"]:
        legal = [(a, p) for a, ok, p in zip(ACTIONS, ev["mask"], ev["probs"]) if ok]
        assert [(nodes[c]["action"], nodes[c]["p"]) for c in ev["children"]] == legal
    assert len(out["events"]) <= 40


def test_relabel_keeps_going_past_first_singleton():
    rollouts = random_rollouts(64, 7, random.Random(0))
    goals = {}
    examples = relabel(rollouts, goals)
    axioms = {key(step(EMPTY, a)[0][0]) for a in ("Ax1", "Ax2", "Ax3")}
    assert examples and any(k not in axioms for k in goals)
    assert all(any(m) and m[t] for _, _, m, t in examples)


def test_tiny_training_saves_reloadable_checkpoint(tmp_path):
    out = tmp_path / "p.pt"
    pol, metrics = train(bootstrap=32, rounds=1, episodes=32, out=out, log=lambda *_: None)
    assert metrics["rounds"][-1]["opt_steps"] > 0
    re = load_policy(str(out))
    assert not re.net.training
    s = step(EMPTY, "Ax1")
    m = mask(s, 6)
    assert re.probs(s[0], parse("P -> P"), 6, m) == pytest.approx(pol.probs(s[0], parse("P -> P"), 6, m), abs=1e-6)


def test_incompatible_checkpoint_raises(tmp_path):
    path = tmp_path / "bad.pt"
    save_checkpoint(path, PolicyNet(ModelConfig()), horizon=7, seed=0, metrics={})
    ck = torch.load(path, weights_only=False)
    ck["actions"] = list(reversed(ACTIONS))
    torch.save(ck, path)
    with pytest.raises(ValueError):
        load_policy(str(path))
