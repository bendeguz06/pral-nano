"""Fresh instances of the three Hilbert axiom schemas."""

from __future__ import annotations

from .formula import Formula, imp, neg, var


def ax1(n: int) -> tuple[Formula, int]:
    a, b = var(n), var(n + 1)
    return imp(a, imp(b, a)), n + 2


def ax2(n: int) -> tuple[Formula, int]:
    a, b, c = var(n), var(n + 1), var(n + 2)
    return imp(imp(a, imp(b, c)), imp(imp(a, b), imp(a, c))), n + 3


def ax3(n: int) -> tuple[Formula, int]:
    a, b = var(n), var(n + 1)
    return imp(imp(neg(a), neg(b)), imp(b, a)), n + 2


AXIOMS = {"Ax1": ax1, "Ax2": ax2, "Ax3": ax3}
