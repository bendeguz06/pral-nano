"""FastAPI entry point for POST /api/search and independent proof replay."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from core import parse, render, verify
from core.formula import _tokenize, variables

CHECKPOINT = Path(__file__).resolve().parents[1] / "checkpoints" / "policy.pt"

app = FastAPI(title="pral-nano")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Policy"],
)


class SearchRequest(BaseModel):
    goal: str
    horizon: int = Field(7, ge=1, le=16)
    budget: int = Field(256, ge=1, le=10_000)
    policy: Literal["auto", "checkpoint", "uniform"] = "auto"


class CheckRequest(BaseModel):
    goal: str


_policy_cache: dict[str, object] = {}


def load_policy(choice: str = "auto"):
    """Returns (policy, kind). auto: checkpoint if present, else uniform.
    checkpoint: the checkpoint or FileNotFoundError. uniform: always uniform."""
    kind = choice
    if choice == "auto":
        kind = "checkpoint" if CHECKPOINT.exists() else "uniform"
    if kind == "checkpoint" and not CHECKPOINT.exists():
        raise FileNotFoundError(f"no checkpoint at {CHECKPOINT.relative_to(CHECKPOINT.parents[1])}")
    if kind not in _policy_cache:
        from learning import load_policy as _load

        _policy_cache[kind] = _load(str(CHECKPOINT) if kind == "checkpoint" else None)
    return _policy_cache[kind], kind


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
        policy, kind = load_policy(req.policy)
    except (ImportError, AttributeError, FileNotFoundError, ValueError) as e:
        raise HTTPException(status_code=503, detail=f"policy unavailable: {e}")
    trace = run_search(goal, policy, req.horizon, req.budget)
    _check_proof(goal, trace)
    response.headers["X-Policy"] = kind
    return trace


MAX_TRUTH_TABLE_VARS = 12


def _evaluate(f, row: dict[int, bool]) -> bool:
    if f[0] == "var":
        return row[f[1]]
    if f[0] == "not":
        return not _evaluate(f[1], row)
    return (not _evaluate(f[1], row)) or _evaluate(f[2], row)


def _var_names(text: str) -> dict[int, str]:
    """x<n> index -> the name the user typed, mirroring core.parse's numbering."""
    names: dict[int, str] = {}
    letters: dict[str, int] = {}
    for t in _tokenize(text):
        if t.startswith("x"):
            names.setdefault(int(t[1:]), t)
        elif t.isalpha():
            names.setdefault(letters.setdefault(t, len(letters)), t)
    return names


@app.post("/api/check")
def api_check(req: CheckRequest) -> dict:
    """Is the goal well formed, and is it a tautology (the only goals a proof can exist for)?
    Always 200; `ok` says whether the frontend should run the search."""
    try:
        goal = parse(req.goal)
    except ValueError as e:
        return {"ok": False, "wellFormed": False, "error": str(e)}
    names = _var_names(req.goal)
    vs = sorted(variables(goal))
    out = {"wellFormed": True, "canonical": render(goal), "variables": [names[v] for v in vs]}
    if len(vs) > MAX_TRUTH_TABLE_VARS:
        return {**out, "ok": True, "tautology": None}
    for bits in range(1 << len(vs)):
        row = {v: bool(bits >> i & 1) for i, v in enumerate(vs)}
        if not _evaluate(goal, row):
            counter = {names[v]: row[v] for v in vs}
            return {**out, "ok": False, "tautology": False, "countermodel": counter,
                    "error": "not a tautology, so no proof exists"}
    return {**out, "ok": True, "tautology": True}
