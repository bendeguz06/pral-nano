# pral-nano

Build one two-hour demo. A tiny Transformer learns from its own proof attempts, guides a search for `P -> P`, and shows the audience which actions it considered.

This file is the contract. `SPEC.md` is background reading: where the two disagree, this file wins.

## Roles and timeline

Your session starts with a line `ROLE=<core|learning|frontend>`. Own only your directory and its tests. The integrator is the human running the hackathon. To change the contract, append a proposal to `CONTRACT_CHANGES.md` and keep working against the current contract until the integrator accepts it.

| ROLE | Session | Owns | Deliver first |
|---|---|---|---|
| core | Claude Code | `core/`, `api/` | `core` functions + tests by T+30, then the FastAPI route |
| learning | Codex | `learning/` | uniform-policy `search` by T+30, then training, checkpoint and trace |
| frontend | Antigravity | `frontend/` | decision tree on `fixtures/search_response.json` by T+30, then live API |

| Time | Milestone |
|---|---|
| T+0:15 | Contract frozen. No changes after this without the integrator. |
| T+0:45 | End-to-end run with a **uniform policy** (no training): API returns a real tree, frontend renders it. |
| T+1:30 | Trained checkpoint replaces the uniform policy. |
| T+1:45 | Feature freeze. Rehearse the demo. |

If training is not working at T+1:30, demo the uniform policy and show the cutoff honestly.

## Environment

- Python 3.11, dependencies in `requirements.txt` (torch CPU, fastapi, uvicorn, pytest). Node 20 for `frontend/`.
- Tests: `pytest -q`. Server: `uvicorn api.main:app --port 8000`, CORS open to `http://localhost:5173`.
- Checkpoint: `checkpoints/policy.pt`. Seed every RNG with `0`. Training must finish in under 5 minutes on a laptop CPU.

## Logic

- Formulas: variables are single uppercase letters in input (`P`, `Q`) and `x0, x1, …` internally. Connectives: `~A` (negation, binds tightest) and `A -> B` (right-associative). Parentheses allowed.
- Axiom schemas (A, B, C are metavariables):
  - **Ax1:** `A -> (B -> A)`
  - **Ax2:** `(A -> (B -> C)) -> ((A -> B) -> (A -> C))`
  - **Ax3:** `(~A -> ~B) -> (B -> A)`
- Stack: an immutable tuple of formulas, top last. Start empty.
- **Push AxN:** append an instance of the schema with fresh variables. Fresh variables come from a counter that is threaded through `step` (store `next_var` with the stack), so replays are deterministic.
- **MP:** requires at least two items. Let `top = stack[-1]`, `below = stack[-2]`. `top` must be `X -> Y`. Unify `X` with `below`, with an occurs check. On success, pop both, push `Y`, and apply the unifier to the **whole** stack. On failure, MP is illegal.
- Each push grows the stack by 1 and each MP shrinks it by 1. An action is legal only if it applies **and** the resulting stack could still reach size 1 in the remaining steps: `len(new) - 1 <= remaining - 1`.
- **solved:** the stack has exactly one formula, and it is alpha-equivalent to the goal (equal after a consistent variable renaming in both directions).

## core API

```python
Formula = ...                     # opaque, hashable
State   = (stack: tuple[Formula, ...], next_var: int)

parse(text: str) -> Formula       # raises ValueError
render(f: Formula) -> str         # canonical text, e.g. "x0 -> x0"
rpn(f: Formula) -> list[str]      # tokens: "->", "~", "V0", "V1", …; variables renumbered by first occurrence
observe(stack, goal) -> list[str] # model input: each stack formula + "SEP", then "GOAL" + goal; one renaming map for the whole stack, a separate one for the goal
step(state, action: str) -> State | None   # None if illegal; action in ACTIONS
mask(state, remaining: int) -> list[bool]  # length 4, order ACTIONS
solved(state, goal: Formula) -> bool
verify(goal: Formula, actions: list[str]) -> bool   # replays from empty state
ACTIONS = ["Ax1", "Ax2", "Ax3", "MP"]
```

The `P -> P` trace below is for tests in `core/tests/` only. Never encode it in `learning/` or `api/`.

```
Ax1  [a->(b->a)]
Ax1  [a->(b->a), c->(d->c)]
Ax2  [a->(b->a), c->(d->c), (e->(f->g))->((e->f)->(e->g))]
MP   [a->(b->a), (c->d)->(c->c)]             # e=c, f=d, g=c
MP   [a->a]                                   # c=a, d=b->a
```

## Learning (Algorithm 1, inline)

1. **Bootstrap.** Run random legal rollouts up to the horizon from the empty state.
2. **Relabel.** Every singleton stack reached during a rollout becomes a goal. Its action prefix is a proof of that goal. Do not stop a rollout at its first singleton, or the data will contain only axioms. Keep the set of discovered goals `G` (canonical, deduplicated) across rounds.
3. **Examples.** For each step in each prefix, input = `core.observe(stack_before_step, goal)`. Target = the action taken. Store the mask the rollout actually used at that step (with its original remaining steps). Skip steps whose mask is all false.
4. **Train** a tiny Transformer (≤2 layers, d=64) with cross-entropy over the 4 actions, with illegal actions masked to `-inf`.
5. **Iterate.** Replace random rollouts with sampling from the policy (temperature 1), conditioned on a goal sampled uniformly from a snapshot of `G`, and repeat steps 2 to 4 for a fixed number of rounds. Relabel with the formula actually reached, even when it differs from the sampled goal. Build a fresh example set each round.
6. **Inference.** Best-first search, as below.

**Search rules.**
- Priority = summed log-probability of the path. Break ties by ascending node `id`.
- Check `solved` when a node is popped, before expanding it.
- A node whose mask is all false is terminal: skip it without spending budget.
- Budget counts expansions, i.e. policy evaluations. Each expansion evaluates the policy once, records the full masked distribution as one event, and creates one child per legal action in `ACTIONS` order.
- Never merge nodes, even when their stacks coincide.
- `status`: `solved` when a popped node is solved, `cutoff` when the budget is spent with frontier left, `exhausted` when the frontier empties.

**Checkpoint.** `checkpoints/policy.pt` stores the weights together with the model config, vocabulary, `ACTIONS` order, horizon, seed and training metrics. Load on CPU in eval mode (dropout off). Raise `ValueError` for an incompatible checkpoint (different action order or vocabulary); the API reports it as a 503.

`learning.load_policy(path)` returns a policy. `load_policy(None)` returns the uniform policy over legal actions.
`learning.search.search(goal: Formula, policy, horizon=7, budget=256) -> dict` returns the API response body below.

## HTTP API

`POST /api/search` with body `{"goal": "P -> P", "horizon": 7, "budget": 256}`. A parse error returns 400.

Optional `"policy"`: `"auto"` (default: the checkpoint if `checkpoints/policy.pt` exists, else uniform), `"checkpoint"` (503 if there is none) or `"uniform"`. The `X-Policy` response header names the policy that ran. The frontend uses `"uniform"` to show the uniform expansion count for any goal.

```json
{
  "status": "solved",
  "nodes": [
    {"id": 0, "parent": null, "action": null, "p": 1.0, "stack": []},
    {"id": 1, "parent": 0, "action": "Ax1", "p": 0.41, "stack": ["x0 -> x1 -> x0"]}
  ],
  "events": [
    {"expand": 0, "mask": [true, true, true, false],
     "probs": [0.41, 0.37, 0.22, 0.0], "children": [1, 2, 3]}
  ],
  "proof": {"node_ids": [0, 1], "actions": ["Ax1"], "verified": true}
}
```

- `status` is one of `solved`, `cutoff` (budget spent) or `exhausted` (no legal nodes left).
- `id`s are integers in creation order. `p` is the conditional probability of the edge from the parent.
- `probs` follows `ACTIONS` order, and masked actions are `0.0`.
- `proof` is `null` unless solved. `verified` is the result of `core.verify`, recomputed by the API, not by search.
- The frontend shows each edge's `p`. Clicking an expanded node shows its stack and all four `probs`.

## Finish line

**Goal 1 (must ship):** load `checkpoints/policy.pt`, search for `P -> P`, replay the winning actions from scratch through `core.verify`, then highlight the verified path. Show the number of expansions next to the uniform policy's, or show its cutoff honestly. Nothing below starts until Goal 1 has been demoed once end to end.

**Stretch goals, in order (only after Goal 1):**
1. Held-out goals that fit the default horizon, e.g. `P -> (Q -> Q)` (7 steps). No retraining: same checkpoint, new goal in the UI.
2. A goal box in the frontend so the audience can type a goal.
3. Longer goals with `horizon` raised to 9–11, e.g. `(P -> Q) -> (P -> P)`. Retrain with a longer bootstrap horizon if needed.
4. Goals that need Ax3 and negation.

Never add a stretch goal's proof to training data or search code. Skip lemma mining, cloud setup and benchmarks.

When handing off, report the command you ran, what passed and any remaining integration issue.
