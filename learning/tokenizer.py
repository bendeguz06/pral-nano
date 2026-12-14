"""Encode (stack, goal, remaining) as token ids: CLS + core.observe(...) + R<remaining>."""

from __future__ import annotations

from core import observe

MAX_VARS = 64
MAX_REMAINING = 32
MAX_LEN = 256

VOCAB: list[str] = (
    ["PAD", "CLS", "SEP", "GOAL", "->", "~"]
    + [f"V{i}" for i in range(MAX_VARS)]
    + [f"R{i}" for i in range(MAX_REMAINING)]
)
INDEX = {t: i for i, t in enumerate(VOCAB)}
PAD = INDEX["PAD"]

# Segment ids: 0 = CLS and stack, 1 = GOAL and goal, 2 = remaining-steps token.
SEG_STACK, SEG_GOAL, SEG_REMAINING = 0, 1, 2


def tokens(stack, goal, remaining: int) -> list[str]:
    return ["CLS", *observe(stack, goal), f"R{remaining}"]


def encode(stack, goal, remaining: int) -> tuple[list[int], list[int]]:
    """Token ids and segment ids. Raises ValueError rather than truncating."""
    toks = tokens(stack, goal, remaining)
    if len(toks) > MAX_LEN:
        raise ValueError(f"input has {len(toks)} tokens, max {MAX_LEN}")
    try:
        ids = [INDEX[t] for t in toks]
    except KeyError as e:
        raise ValueError(f"token {e.args[0]!r} not in vocabulary") from None
    seg, segs = SEG_STACK, []
    for t in toks:
        if t == "GOAL":
            seg = SEG_GOAL
        elif t[0] == "R":
            seg = SEG_REMAINING
        segs.append(seg)
    return ids, segs
