"""Formula representation, parsing, canonical rendering and RPN encoding.

A formula is a nested tuple, so it is immutable and hashable:
  ("var", n)        variable x<n>
  ("not", A)        ~A
  ("imp", A, B)     A -> B
"""

from __future__ import annotations

import re

Formula = tuple


def var(n: int) -> Formula:
    return ("var", n)


def neg(a: Formula) -> Formula:
    return ("not", a)


def imp(a: Formula, b: Formula) -> Formula:
    return ("imp", a, b)


_TOKEN = re.compile(r"\s*(->|~|\(|\)|x\d+|[A-Z])")


def _tokenize(text: str) -> list[str]:
    tokens, pos, text = [], 0, text.rstrip()
    while pos < len(text):
        m = _TOKEN.match(text, pos)
        if not m:
            raise ValueError(f"unexpected character at {pos}: {text[pos:]!r}")
        tokens.append(m.group(1))
        pos = m.end()
    return tokens


def parse(text: str) -> Formula:
    """Parse `P -> ~Q`-style text. Letters map to x0, x1, ... by first occurrence;
    `x<n>` is accepted verbatim. Raises ValueError on bad input."""
    tokens = _tokenize(text)
    if not tokens:
        raise ValueError("empty formula")
    letters: dict[str, int] = {}
    pos = 0

    def peek():
        return tokens[pos] if pos < len(tokens) else None

    def eat(tok=None):
        nonlocal pos
        t = peek()
        if t is None or (tok is not None and t != tok):
            raise ValueError(f"expected {tok or 'a token'}, got {'end of formula' if t is None else repr(t)}")
        pos += 1
        return t

    def implication():
        left = unary()
        if peek() == "->":
            eat("->")
            return imp(left, implication())  # right-associative
        return left

    def unary():
        t = peek()
        if t == "~":
            eat()
            return neg(unary())
        if t == "(":
            eat()
            f = implication()
            eat(")")
            return f
        if t is not None and t.startswith("x"):
            eat()
            return var(int(t[1:]))
        if t is not None and t.isalpha():
            eat()
            return var(letters.setdefault(t, len(letters)))
        if t is None:
            raise ValueError("formula ends too early")
        raise ValueError(f"unexpected token {t!r}")

    f = implication()
    if pos != len(tokens):
        raise ValueError(f"trailing tokens: {tokens[pos:]}")
    return f


def render(f: Formula) -> str:
    """Canonical text with minimal parentheses, e.g. 'x0 -> x1 -> x0'."""
    kind = f[0]
    if kind == "var":
        return f"x{f[1]}"
    if kind == "not":
        inner = render(f[1])
        return f"~({inner})" if f[1][0] == "imp" else f"~{inner}"
    left = render(f[1])
    if f[1][0] == "imp":
        left = f"({left})"
    return f"{left} -> {render(f[2])}"


def _rpn_into(f: Formula, names: dict[int, int], out: list[str]) -> None:
    if f[0] == "var":
        out.append(f"V{names.setdefault(f[1], len(names))}")
    elif f[0] == "not":
        _rpn_into(f[1], names, out)
        out.append("~")
    else:
        _rpn_into(f[1], names, out)
        _rpn_into(f[2], names, out)
        out.append("->")


def rpn(f: Formula) -> list[str]:
    """Postfix tokens; variables renumbered V0, V1, ... by first occurrence."""
    out: list[str] = []
    _rpn_into(f, {}, out)
    return out


def observe(stack: tuple[Formula, ...], goal: Formula) -> list[str]:
    """Model input: stack formulas bottom to top, each followed by SEP, then GOAL
    and the goal. One renaming map spans the whole stack, so variables shared
    between stack items stay shared; the goal gets its own map."""
    names: dict[int, int] = {}
    out: list[str] = []
    for f in stack:
        _rpn_into(f, names, out)
        out.append("SEP")
    out.append("GOAL")
    _rpn_into(goal, {}, out)
    return out


def variables(f: Formula) -> set[int]:
    if f[0] == "var":
        return {f[1]}
    return set().union(*(variables(c) for c in f[1:]))
