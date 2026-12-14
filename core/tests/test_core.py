import pytest

from core import ACTIONS, EMPTY, mask, parse, render, rpn, solved, step, verify

IDENTITY = ["Ax1", "Ax1", "Ax2", "MP", "MP"]


def stacks_after(actions):
    state, out = EMPTY, []
    for a in actions:
        state = step(state, a)
        assert state is not None, a
        out.append([render(f) for f in state[0]])
    return state, out


def test_identity_trace_derives_p_implies_p():
    state, stacks = stacks_after(IDENTITY)
    assert stacks == [
        ["x0 -> x1 -> x0"],
        ["x0 -> x1 -> x0", "x2 -> x3 -> x2"],
        ["x0 -> x1 -> x0", "x2 -> x3 -> x2", "(x4 -> x5 -> x6) -> (x4 -> x5) -> x4 -> x6"],
        ["x0 -> x1 -> x0", "(x2 -> x3) -> x2 -> x2"],
        ["x0 -> x0"],
    ]
    goal = parse("P -> P")
    assert solved(state, goal)
    assert verify(goal, IDENTITY)


def test_verify_rejects_wrong_proofs():
    goal = parse("P -> P")
    assert not verify(goal, IDENTITY[:-1])
    assert not verify(goal, ["MP"])
    assert not verify(parse("P -> Q"), IDENTITY)
    assert not verify(goal, ["Ax1", "Ax1", "Ax2", "MP", "Bogus"])


def test_parse_render_roundtrip():
    assert render(parse("P -> Q -> P")) == "x0 -> x1 -> x0"
    assert render(parse("(P -> Q) -> P")) == "(x0 -> x1) -> x0"
    assert render(parse("~~P -> ~(P -> Q)")) == "~~x0 -> ~(x0 -> x1)"
    assert parse("x3 -> x3") == parse("x3->x3")
    for bad in ["", "P ->", "(P", "P Q", "p", "P & Q"]:
        with pytest.raises(ValueError):
            parse(bad)


def test_rpn_renumbers_by_first_occurrence():
    assert rpn(parse("x7 -> ~x2 -> x7")) == ["V0", "V1", "~", "V0", "->", "->"]


def test_alpha_equivalence_is_bijective():
    state = ((parse("x5 -> x9"),), 10)
    assert solved(state, parse("P -> Q"))
    assert not solved(state, parse("P -> P"))
    assert not solved(((parse("x1 -> x1"),), 2), parse("P -> Q"))


def test_mp_occurs_check():
    # top = x0 -> x1, below = x0 -> x0 unifies; top = (x0 -> x0) -> x1 vs below x0 fails occurs check
    state = ((parse("x0"), parse("(x0 -> x0) -> x1")), 2)
    assert step(state, "MP") is None


def test_mp_applies_unifier_to_whole_stack():
    # unifying x1 -> x1 with x0 binds x0, which also rewrites the untouched bottom item
    state = ((parse("x0 -> x1"), parse("x0"), parse("(x1 -> x1) -> x3")), 4)
    new = step(state, "MP")
    assert [render(f) for f in new[0]] == ["(x1 -> x1) -> x1", "x3"]
    assert new[1] == 4


def test_mask_respects_horizon():
    assert mask(EMPTY, 7) == [True, True, True, False]
    assert mask(EMPTY, 0) == [False] * 4
    s, _ = stacks_after(["Ax1", "Ax1"])
    # 2 steps left: a push leaves 3 items, too many to reduce in 1 step; MP unifies
    assert mask(s, 2) == [False, False, False, True]
    assert mask(s, 3) == [True, True, True, True]
    assert len(ACTIONS) == 4


def test_mask_allows_mp_when_needed():
    s, _ = stacks_after(["Ax1", "Ax1", "Ax2", "MP"])
    assert mask(s, 1) == [False, False, False, True]


def test_mask_and_sibling_branches_leave_parent_unchanged():
    parent, _ = stacks_after(["Ax1", "Ax1"])
    snapshot = (tuple(parent[0]), parent[1])

    first_mask = mask(parent, 5)
    siblings = {a: step(parent, a) for a in ACTIONS}
    deeper = step(step(siblings["Ax2"], "MP"), "MP")  # explore one branch further
    assert deeper is not None

    assert parent == snapshot and parent[1] == 4
    assert mask(parent, 5) == first_mask
    # re-expanding in reverse order gives identical children, including next_var
    assert {a: step(parent, a) for a in reversed(ACTIONS)} == siblings
    assert siblings["Ax1"][1] == 6 and siblings["Ax2"][1] == 7 and siblings["MP"][1] == 4


def test_observe_keeps_variable_sharing_across_the_stack():
    from core import observe

    shared = (parse("x0 -> x0"), parse("x0 -> x1"))  # MP illegal (occurs check)
    apart = (parse("x0 -> x0"), parse("x2 -> x1"))  # MP legal
    assert step((shared, 2), "MP") is None and step((apart, 3), "MP") is not None
    goal = parse("P -> P")
    assert observe(shared, goal) == ["V0", "V0", "->", "SEP", "V0", "V1", "->", "SEP", "GOAL", "V0", "V0", "->"]
    assert observe(apart, goal) == ["V0", "V0", "->", "SEP", "V1", "V2", "->", "SEP", "GOAL", "V0", "V0", "->"]


def test_observe_goal_has_its_own_map_and_empty_stack():
    from core import observe

    assert observe((), parse("x9 -> x4")) == ["GOAL", "V0", "V1", "->"]
    assert observe((parse("x4"),), parse("x4 -> x4")) == ["V0", "SEP", "GOAL", "V0", "V0", "->"]
