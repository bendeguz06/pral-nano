"""Uniform and trained policies, and checkpoint save/load."""

from __future__ import annotations

import torch

from core import ACTIONS

from .model import ModelConfig, PolicyNet, collate, masked_log_softmax
from .tokenizer import VOCAB, encode


class UniformPolicy:
    name = "uniform"
    meta: dict = {}

    def probs(self, stack, goal, remaining: int, mask: list[bool]) -> list[float]:
        n = sum(mask)
        return [1.0 / n if m else 0.0 for m in mask]


class ModelPolicy:
    name = "checkpoint"

    def __init__(self, net: PolicyNet, meta: dict | None = None):
        self.net = net.eval()
        self.meta = meta or {}

    @torch.inference_mode()
    def probs_batch(self, items: list[tuple], masks: list[list[bool]]) -> list[list[float]]:
        """items: (stack, goal, remaining) triples. Masked entries are exactly 0.0."""
        ids, segs = collate([encode(*it) for it in items])
        lp = masked_log_softmax(self.net(ids, segs), torch.tensor(masks))
        return [[float(x) for x in row] for row in lp.exp()]

    def probs(self, stack, goal, remaining: int, mask: list[bool]) -> list[float]:
        return self.probs_batch([(stack, goal, remaining)], [mask])[0]


def save_checkpoint(path, net: PolicyNet, *, horizon: int, seed: int, metrics: dict) -> None:
    torch.save(
        {
            "state_dict": net.state_dict(),
            "config": net.cfg.to_dict(),
            "vocab": VOCAB,
            "actions": ACTIONS,
            "horizon": horizon,
            "seed": seed,
            "metrics": metrics,
        },
        path,
    )


def load_policy(path: str | None):
    """None -> uniform over legal actions. Otherwise a CPU eval-mode ModelPolicy.
    Raises ValueError for an incompatible checkpoint."""
    if path is None:
        return UniformPolicy()
    ckpt = torch.load(path, map_location="cpu", weights_only=False)
    if not isinstance(ckpt, dict) or "state_dict" not in ckpt:
        raise ValueError("not a pral-nano checkpoint")
    if ckpt.get("actions") != ACTIONS:
        raise ValueError(f"checkpoint action order {ckpt.get('actions')} != {ACTIONS}")
    if ckpt.get("vocab") != VOCAB:
        raise ValueError("checkpoint vocabulary differs from learning.tokenizer.VOCAB")
    net = PolicyNet(ModelConfig(**ckpt["config"]))
    net.load_state_dict(ckpt["state_dict"])
    meta = {k: ckpt.get(k) for k in ("config", "horizon", "seed", "metrics")}
    return ModelPolicy(net, meta)
