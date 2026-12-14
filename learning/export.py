"""Export the checkpoint for in-browser inference, plus Python traces the browser port must match.

Run: python -m learning.export [--ckpt checkpoints/policy.pt]
Writes frontend/public/model/{policy.json,policy.bin} and frontend/src/engine/parity.json.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch

from core import parse

from . import load_policy
from .search import search

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "frontend" / "public" / "model"
PARITY = ROOT / "frontend" / "src" / "engine" / "parity.json"

# Goals for the parity check only; none of this reaches training.
PARITY_RUNS = [
    ("checkpoint", "P -> P", 7, 256),
    ("checkpoint", "P -> (Q -> Q)", 7, 256),
    ("checkpoint", "(P -> Q) -> (P -> P)", 7, 64),
    ("checkpoint", "~P -> (P -> Q)", 7, 64),
    ("uniform", "P -> P", 7, 256),
    ("uniform", "~~P -> P", 5, 64),
    ("uniform", "(P -> ~Q) -> R", 4, 64),
]


def export(ckpt_path: Path) -> None:
    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    tensors, chunks, offset = {}, [], 0
    for name, t in ckpt["state_dict"].items():
        a = t.detach().to(torch.float32).contiguous()
        tensors[name] = {"offset": offset, "shape": list(a.shape)}
        chunks.append(_to_bytes(a))
        offset += a.numel()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    (MODEL_DIR / "policy.bin").write_bytes(b"".join(chunks))
    meta = {k: ckpt[k] for k in ("config", "vocab", "actions", "horizon", "seed", "metrics")}
    (MODEL_DIR / "policy.json").write_text(json.dumps({**meta, "tensors": tensors}))

    trained, uniform = load_policy(str(ckpt_path)), load_policy(None)
    runs = []
    for kind, goal, horizon, budget in PARITY_RUNS:
        pol = trained if kind == "checkpoint" else uniform
        runs.append({"policy": kind, "goal": goal, "horizon": horizon, "budget": budget,
                     "trace": search(parse(goal), pol, horizon, budget)})
    PARITY.parent.mkdir(parents=True, exist_ok=True)
    PARITY.write_text(json.dumps(runs))
    print(f"wrote {MODEL_DIR}/policy.{{json,bin}} ({offset} floats) and {PARITY}")


def _to_bytes(a: torch.Tensor) -> bytes:
    """float32 little-endian bytes without numpy."""
    import struct
    flat = a.reshape(-1).tolist()
    return struct.pack(f"<{len(flat)}f", *flat)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=Path, default=ROOT / "checkpoints" / "policy.pt")
    export(ap.parse_args().ckpt)


if __name__ == "__main__":
    main()
