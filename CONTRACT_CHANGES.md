# Contract changes

## 2026-12-14: take three improvements from SPEC.md (accepted by the integrator)

AGENTS.md stays the contract. Status names, `step` returning `None`, `~` negation, trace fields and file layout are unchanged.

1. **Shared variable renaming in the model input.** New `core.observe(stack, goal)`. Encoding each stack formula with its own `rpn` made distinct states identical, e.g. `[x0 -> x0, x0 -> x1]` (MP illegal) and `[x0 -> x0, x2 -> x1]` (MP legal) both became `V0 V0 -> SEP V0 V1 ->`. Learning must build inputs with `observe`.
2. **Precise search and training rules.** Tie-break by node id, check `solved` on pop, budget = expansions, terminal nodes cost nothing, no node merging; rollouts keep going past the first singleton, store original masks, keep `G` across rounds.
3. **Checkpoint metadata.** Config, vocabulary, action order, horizon, seed and metrics saved with the weights; incompatible checkpoints raise `ValueError` (API: 503).

## 2026-12-14: optional `policy` field on `POST /api/search` (proposed; merging the `api/policy-choice` branch accepts it)

Goal 1 shows the trained policy's expansion count next to the uniform policy's. Once `checkpoints/policy.pt` exists, the API always used it, so the uniform count could only come from a fixture, and only for `P -> P`.

- Request: optional `"policy": "auto" | "checkpoint" | "uniform"`, default `"auto"` (unchanged behaviour). An unknown value returns 422.
- `"checkpoint"` with no checkpoint file returns 503. `"uniform"` always uses `load_policy(None)`.
- Response body unchanged. The `X-Policy` header names the policy that ran.
- Learning: no change. Frontend: send two requests (default and `"uniform"`) to compare on any goal.

## 2026-12-14: expose `X-Policy` through CORS (proposed by frontend)

The browser cannot read `X-Policy` from a cross-origin response unless the server lists it in `Access-Control-Expose-Headers`. With the current `CORSMiddleware`, `response.headers.get("X-Policy")` returns `null` on `http://localhost:5173`, so the viewer shows "Policy: unknown". Fix (api/, one line): `CORSMiddleware(..., expose_headers=["X-Policy"])`. No change to the body or other roles.

## 2026-12-14: remaining-steps token in the model input (proposed by learning)

Learning step 3 says input = `core.observe(stack, goal)`. The policy then cannot tell "one step left" from "six left" except through the mask, which only says what is legal, not what is wise.

- Learning feeds `["CLS", *core.observe(stack, goal), f"R{remaining}"]`. `remaining` is the rollout's original steps left (training) or `horizon - depth` (search). `core.observe` is unchanged.
- Vocabulary: `PAD CLS SEP GOAL -> ~ V0..V63 R0..R31`, max 256 tokens. Oversize input raises `ValueError`; nothing is truncated.
- Core, API, frontend: no change.

## 2026-12-14: `POST /api/check` and a formula keyboard (proposed for the demo)

The audience builds the goal on an on-screen keyboard (P Q R S, ¬, →, parentheses), so the UI needs to know whether a goal is valid before it runs a search.

- Request `{"goal": "P -> P"}`. Always 200. Response: `ok`, `wellFormed`, `error?`, `canonical?` (`core.render`), `variables?`, `tautology` (`true | false | null` when there are more than 12 variables), `countermodel?` (a row that makes the goal false, by the names typed).
- The parse is `core.parse`. A goal that is not a tautology has no proof, so the frontend does not run the search for it.
- The frontend sends `→`/`¬` as `->`/`~`. `/api/search` is unchanged.
