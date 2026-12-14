"""Drive the ASGI app directly (httpx/TestClient are not in requirements)."""

import asyncio
import copy
import json
from pathlib import Path

import pytest

import api.main as main

FIXTURE = json.loads((Path(__file__).resolve().parents[2] / "fixtures/search_response.json").read_text())


def call(method, path, body=None, headers=()):
    raw = json.dumps(body).encode() if body is not None else b""
    scope = {
        "type": "http", "method": method, "path": path, "raw_path": path.encode(),
        "query_string": b"", "scheme": "http", "server": ("test", 80), "client": ("test", 1),
        "http_version": "1.1", "root_path": "",
        "headers": [(b"content-type", b"application/json"), *headers],
    }
    sent = []

    async def receive():
        return {"type": "http.request", "body": raw, "more_body": False}

    async def send(msg):
        sent.append(msg)

    asyncio.run(main.app(scope, receive, send))
    start = next(m for m in sent if m["type"] == "http.response.start")
    body = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    hdrs = {k.decode(): v.decode() for k, v in start["headers"]}
    is_json = hdrs.get("content-type", "").startswith("application/json")
    return start["status"], hdrs, (json.loads(body) if is_json else body)


@pytest.fixture
def fake_search(monkeypatch):
    seen = {}

    def search(goal, policy, horizon, budget):
        seen.update(goal=goal, policy=policy, horizon=horizon, budget=budget)
        return copy.deepcopy(FIXTURE)

    monkeypatch.setattr(main, "load_policy", lambda choice="auto": ("POLICY", "uniform"))
    monkeypatch.setattr(main, "run_search", search)
    return seen


def test_passes_trace_through_and_verifies_proof(fake_search):
    # fixture proof is [Ax1], which genuinely proves P -> Q -> P
    status, hdrs, body = call("POST", "/api/search", {"goal": "P -> Q -> P", "horizon": 5, "budget": 9})
    assert status == 200
    assert body["proof"]["verified"] is True
    assert body["nodes"] == FIXTURE["nodes"] and body["events"] == FIXTURE["events"]
    assert hdrs["x-policy"] == "uniform"
    assert fake_search["horizon"] == 5 and fake_search["budget"] == 9


def test_verified_is_recomputed_not_trusted(fake_search):
    status, _, body = call("POST", "/api/search", {"goal": "P -> P"})
    assert status == 200
    assert body["proof"]["verified"] is False  # fixture claimed True
    assert fake_search["horizon"] == 7 and fake_search["budget"] == 256


def test_parse_error_is_400(fake_search):
    status, _, body = call("POST", "/api/search", {"goal": "P ->"})
    assert status == 400 and "parse" in body["detail"]


def test_missing_learning_is_503(monkeypatch):
    def broken(choice="auto"):
        raise ImportError("learning.load_policy not implemented")

    monkeypatch.setattr(main, "load_policy", broken)
    status, _, body = call("POST", "/api/search", {"goal": "P -> P"})
    assert status == 503


def test_cors_allows_frontend():
    status, hdrs, _ = call("OPTIONS", "/api/search", headers=[
        (b"origin", b"http://localhost:5173"), (b"access-control-request-method", b"POST")])
    assert status == 200
    assert hdrs["access-control-allow-origin"] == "http://localhost:5173"


@pytest.fixture
def fake_learning(monkeypatch, tmp_path):
    """Real load_policy routing with a stub learning module and a temp checkpoint path."""
    import sys
    import types

    loaded = []
    stub = types.ModuleType("learning")
    stub.load_policy = lambda path: loaded.append(path) or f"policy:{path}"
    monkeypatch.setitem(sys.modules, "learning", stub)
    monkeypatch.setattr(main, "CHECKPOINT", tmp_path / "checkpoints" / "policy.pt")
    monkeypatch.setattr(main, "_policy_cache", {})
    monkeypatch.setattr(main, "run_search", lambda goal, policy, horizon, budget: copy.deepcopy(FIXTURE))
    return loaded


def test_policy_choice_without_checkpoint(fake_learning):
    assert call("POST", "/api/search", {"goal": "P -> P"})[1]["x-policy"] == "uniform"
    assert call("POST", "/api/search", {"goal": "P -> P", "policy": "uniform"})[1]["x-policy"] == "uniform"
    status, _, body = call("POST", "/api/search", {"goal": "P -> P", "policy": "checkpoint"})
    assert status == 503 and "checkpoint" in body["detail"]
    assert fake_learning == [None]  # uniform loaded once, then cached


def test_policy_choice_with_checkpoint(fake_learning):
    main.CHECKPOINT.parent.mkdir()
    main.CHECKPOINT.write_bytes(b"")
    assert call("POST", "/api/search", {"goal": "P -> P"})[1]["x-policy"] == "checkpoint"
    assert call("POST", "/api/search", {"goal": "P -> P", "policy": "uniform"})[1]["x-policy"] == "uniform"
    assert call("POST", "/api/search", {"goal": "P -> P", "policy": "checkpoint"})[1]["x-policy"] == "checkpoint"
    assert fake_learning == [str(main.CHECKPOINT), None]


def test_unknown_policy_is_rejected(fake_learning):
    assert call("POST", "/api/search", {"goal": "P -> P", "policy": "best"})[0] == 422


def test_cors_exposes_x_policy(fake_search):
    _, hdrs, _ = call("POST", "/api/search", {"goal": "P -> P"}, headers=[(b"origin", b"http://localhost:5173")])
    assert hdrs["access-control-expose-headers"] == "X-Policy"


def test_check_accepts_tautology():
    status, _, body = call("POST", "/api/check", {"goal": "P -> P"})
    assert status == 200
    assert body["ok"] and body["tautology"] and body["canonical"] == "x0 -> x0"
    assert body["variables"] == ["P"]


def test_check_rejects_parse_error():
    status, _, body = call("POST", "/api/check", {"goal": "P -> "})
    assert status == 200
    assert body["ok"] is False and body["wellFormed"] is False and body["error"]


def test_check_rejects_non_tautology_with_countermodel():
    status, _, body = call("POST", "/api/check", {"goal": "P -> Q"})
    assert body["ok"] is False and body["wellFormed"] is True and body["tautology"] is False
    assert body["countermodel"] == {"P": True, "Q": False}


def test_check_handles_negation():
    assert call("POST", "/api/check", {"goal": "(~Q -> ~P) -> (P -> Q)"})[2]["tautology"] is True
    assert call("POST", "/api/check", {"goal": "~~P -> P"})[2]["tautology"] is True
