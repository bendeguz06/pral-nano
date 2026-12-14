"""FastAPI entry point for POST /api/search and independent proof replay."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from core import parse, verify

CHECKPOINT = Path(__file__).resolve().parents[1] / "checkpoints" / "policy.pt"

app = FastAPI(title="pral-nano")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class SearchRequest(BaseModel):
    goal: str
    horizon: int = Field(7, ge=1, le=16)
    budget: int = Field(256, ge=1, le=10_000)


_policy_cache: dict[str, object] = {}


def load_policy():
    """Trained checkpoint if present, else the uniform policy. Returns (policy, kind)."""
    if "policy" not in _policy_cache:
        from learning import load_policy as _load

        path = CHECKPOINT if CHECKPOINT.exists() else None
        _policy_cache["policy"] = _load(str(path) if path else None)
        _policy_cache["kind"] = "checkpoint" if path else "uniform"
    return _policy_cache["policy"], _policy_cache["kind"]


def run_search(goal, policy, horizon: int, budget: int) -> dict:
    from learning.search import search

    return search(goal, policy, horizon=horizon, budget=budget)


def _check_proof(goal, trace: dict) -> None:
    """Overwrite proof.verified with an independent replay through core.verify."""
    proof = trace.get("proof")
    if proof is None:
        return
    nodes = trace["nodes"]
    ids = proof["node_ids"]
    path_actions = [nodes[i]["action"] for i in ids[1:]]
    proof["verified"] = path_actions == proof["actions"] and verify(goal, proof["actions"])


@app.post("/api/search")
def api_search(req: SearchRequest, response: Response) -> dict:
    try:
        goal = parse(req.goal)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"cannot parse goal: {e}")
    try:
        policy, kind = load_policy()
    except (ImportError, AttributeError, FileNotFoundError, ValueError) as e:
        raise HTTPException(status_code=503, detail=f"policy unavailable: {e}")
    trace = run_search(goal, policy, req.horizon, req.budget)
    _check_proof(goal, trace)
    response.headers["X-Policy"] = kind
    return trace
