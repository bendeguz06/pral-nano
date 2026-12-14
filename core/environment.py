"""Stack transitions, legal action masks, goal matching and proof replay."""

from __future__ import annotations

from .axioms import AXIOMS
from .formula import Formula, rpn
from .unification import apply, unify

ACTIONS = ["Ax1", "Ax2", "Ax3", "MP"]
State = tuple  # (stack: tuple[Formula, ...], next_var: int)
EMPTY: State = ((), 0)


def step(state: State, action: str) -> State | None:
    """Apply one action; None if it does not apply (ignores the horizon)."""
    stack, next_var = state
    if action in AXIOMS:
        f, next_var = AXIOMS[action](next_var)
        return stack + (f,), next_var
    if action != "MP":
        raise ValueError(f"unknown action {action!r}")
    if len(stack) < 2:
        return None
    below, top = stack[-2], stack[-1]
    if top[0] != "imp":
        return None
    s = unify(top[1], below)
    if s is None:
        return None
    new = stack[:-2] + (top[2],)
    return tuple(apply(f, s) for f in new), next_var


def mask(state: State, remaining: int) -> list[bool]:
    """Legal actions: applicable, and the new stack can still shrink to one item."""
    out = []
    for a in ACTIONS:
        new = step(state, a)
        out.append(new is not None and len(new[0]) - 1 <= remaining - 1)
    return out


def alpha_equal(a: Formula, b: Formula) -> bool:
    return rpn(a) == rpn(b)


def solved(state: State, goal: Formula) -> bool:
    stack = state[0]
    return len(stack) == 1 and alpha_equal(stack[0], goal)


def verify(goal: Formula, actions: list[str]) -> bool:
    """Replay actions from the empty state and check the result proves goal."""
    state = EMPTY
    for a in actions:
        if a not in ACTIONS:
            return False
        state = step(state, a)
        if state is None:
            return False
    return solved(state, goal)
