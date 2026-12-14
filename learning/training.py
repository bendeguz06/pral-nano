"""Bootstrap rollouts, relabel singleton stacks and train the policy (Algorithm 1).

Run: python -m learning.training [--rounds 10 --episodes 512 --horizon 7]
"""

from __future__ import annotations

import argparse
import random
import time
from dataclasses import dataclass
from pathlib import Path

import torch

from core import ACTIONS, EMPTY, mask, rpn, step
from core.axioms import AXIOMS

from .model import ModelConfig, PolicyNet, collate, masked_log_softmax
from .policy import ModelPolicy, save_checkpoint
from .tokenizer import encode

SEED = 0
AXIOM_KEYS = {tuple(rpn(ax(0)[0])) for ax in AXIOMS.values()}
CHECKPOINT = Path(__file__).resolve().parents[1] / "checkpoints" / "policy.pt"


@dataclass
class Step:
    stack: tuple  # stack before the action
    remaining: int  # steps left before the action
    mask: list[bool]  # the mask the rollout used
    action: str
    after: tuple  # stack after the action


def key(f) -> tuple:
    """Canonical, alpha-invariant goal key."""
    return tuple(rpn(f))


# ---------------------------------------------------------------- rollouts


def random_rollouts(n: int, horizon: int, rng: random.Random) -> list[list[Step]]:
    """Uniformly random legal actions from the empty state, up to the horizon."""
    out = []
    for _ in range(n):
        state, steps = EMPTY, []
        for t in range(horizon):
            remaining = horizon - t
            m = mask(state, remaining)
            if not any(m):
                break
            action = rng.choice([a for a, ok in zip(ACTIONS, m) if ok])
            new = step(state, action)
            steps.append(Step(state[0], remaining, m, action, new[0]))
            state = new
        out.append(steps)
    return out


def policy_rollouts(policy: ModelPolicy, goals: list, n: int, horizon: int, rng: random.Random) -> list[list[Step]]:
    """Sample at temperature 1, each episode conditioned on a goal drawn uniformly
    from `goals`. Active episodes are batched by step."""
    episodes = [{"state": EMPTY, "goal": rng.choice(goals), "steps": []} for _ in range(n)]
    for t in range(horizon):
        remaining = horizon - t
        active = []
        for ep in episodes:
            m = mask(ep["state"], remaining)
            if any(m) and len(ep["steps"]) == t:
                active.append((ep, m))
        if not active:
            break
        probs = policy.probs_batch([(ep["state"][0], ep["goal"], remaining) for ep, _ in active], [m for _, m in active])
        for (ep, m), p in zip(active, probs):
            action = rng.choices(ACTIONS, weights=p)[0]
            new = step(ep["state"], action)
            ep["steps"].append(Step(ep["state"][0], remaining, m, action, new[0]))
            ep["state"] = new
    return [ep["steps"] for ep in episodes]


# ---------------------------------------------------------------- relabel


def relabel(rollouts: list[list[Step]], goals: dict) -> list[tuple]:
    """Every singleton stack reached becomes a goal; its prefix is a proof of it.
    Adds new goals to `goals` (key -> formula). Returns examples
    (ids, segs, mask, target_index)."""
    examples = []
    for steps in rollouts:
        for i, s in enumerate(steps):
            if len(s.after) != 1:
                continue
            goal = s.after[0]
            goals.setdefault(key(goal), goal)
            for p in steps[: i + 1]:
                if not any(p.mask):
                    continue
                ids, segs = encode(p.stack, goal, p.remaining)
                examples.append((ids, segs, p.mask, ACTIONS.index(p.action)))
    return examples


# ---------------------------------------------------------------- train


def train_epoch(net: PolicyNet, opt, examples: list[tuple], batch_size: int, rng: random.Random) -> tuple[float, int]:
    net.train()
    order = list(range(len(examples)))
    rng.shuffle(order)
    total, steps = 0.0, 0
    for b in range(0, len(order), batch_size):
        batch = [examples[i] for i in order[b : b + batch_size]]
        ids, segs = collate([(e[0], e[1]) for e in batch])
        m = torch.tensor([e[2] for e in batch])
        y = torch.tensor([e[3] for e in batch])
        lp = masked_log_softmax(net(ids, segs), m)
        loss = -lp.gather(1, y[:, None]).mean()
        opt.zero_grad()
        loss.backward()
        opt.step()
        total += loss.item() * len(batch)
        steps += 1
    net.eval()
    return total / max(len(examples), 1), steps


def train(
    horizon: int = 7,
    bootstrap: int = 512,
    rounds: int = 10,
    episodes: int = 512,
    epochs: int = 1,
    batch_size: int = 64,
    lr: float = 1e-3,
    out: Path | None = CHECKPOINT,
    log=print,
) -> tuple[ModelPolicy, dict]:
    torch.set_num_threads(1)  # tiny tensors: more threads only add sync overhead
    random.seed(SEED)
    torch.manual_seed(SEED)
    rng = random.Random(SEED)
    net = PolicyNet(ModelConfig())
    opt = torch.optim.Adam(net.parameters(), lr=lr)
    policy = ModelPolicy(net)
    goals: dict = {}
    t0 = time.time()
    history = []
    opt_steps = 0

    for r in range(rounds + 1):
        if r == 0:
            rollouts = random_rollouts(bootstrap, horizon, rng)
        else:
            snapshot = list(goals.values())
            rollouts = policy_rollouts(policy, snapshot, episodes, horizon, rng)
        examples = relabel(rollouts, goals)
        loss = 0.0
        for _ in range(epochs):
            loss, n = train_epoch(net, opt, examples, batch_size, rng)
            opt_steps += n
        row = {
            "round": r,
            "source": "random" if r == 0 else "policy",
            "loss": round(loss, 4),
            "examples": len(examples),
            "goals": len(goals),
            "non_axiom_goals": sum(1 for k in goals if k not in AXIOM_KEYS),
            "opt_steps": opt_steps,
            "elapsed_s": round(time.time() - t0, 1),
        }
        history.append(row)
        log(row)

    metrics = {"rounds": history, "goals": len(goals), "elapsed_s": round(time.time() - t0, 1)}
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        save_checkpoint(out, net, horizon=horizon, seed=SEED, metrics=metrics)
        log(f"saved {out}")
    return policy, metrics


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--horizon", type=int, default=7)
    ap.add_argument("--bootstrap", type=int, default=512)
    ap.add_argument("--rounds", type=int, default=10)
    ap.add_argument("--episodes", type=int, default=512)
    ap.add_argument("--epochs", type=int, default=1)
    ap.add_argument("--out", type=Path, default=CHECKPOINT)
    a = ap.parse_args()
    train(a.horizon, a.bootstrap, a.rounds, a.episodes, a.epochs, out=a.out)


if __name__ == "__main__":
    main()
