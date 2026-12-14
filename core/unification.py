"""Unification with an occurs check and substitution over formulas."""

from __future__ import annotations

from .formula import Formula

Subst = dict[int, Formula]


def _walk(f: Formula, s: Subst) -> Formula:
    while f[0] == "var" and f[1] in s:
        f = s[f[1]]
    return f


def apply(f: Formula, s: Subst) -> Formula:
    """Fully apply substitution s to f."""
    f = _walk(f, s)
    if f[0] == "var":
        return f
    return (f[0], *(apply(c, s) for c in f[1:]))


def _occurs(n: int, f: Formula, s: Subst) -> bool:
    f = _walk(f, s)
    if f[0] == "var":
        return f[1] == n
    return any(_occurs(n, c, s) for c in f[1:])


def unify(a: Formula, b: Formula, s: Subst | None = None) -> Subst | None:
    """Most general unifier extending s, or None. Does not mutate s."""
    s = dict(s or {})
    todo = [(a, b)]
    while todo:
        x, y = todo.pop()
        x, y = _walk(x, s), _walk(y, s)
        if x == y:
            continue
        if x[0] == "var":
            if _occurs(x[1], y, s):
                return None
            s[x[1]] = y
        elif y[0] == "var":
            todo.append((y, x))
        elif x[0] == y[0]:
            todo.extend(zip(x[1:], y[1:]))
        else:
            return None
    return s
