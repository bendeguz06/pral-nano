# Contract changes

## 2026-12-14: take three improvements from SPEC.md (accepted by the integrator)

AGENTS.md stays the contract. Status names, `step` returning `None`, `~` negation, trace fields and file layout are unchanged.

1. **Shared variable renaming in the model input.** New `core.observe(stack, goal)`. Encoding each stack formula with its own `rpn` made distinct states identical, e.g. `[x0 -> x0, x0 -> x1]` (MP illegal) and `[x0 -> x0, x2 -> x1]` (MP legal) both became `V0 V0 -> SEP V0 V1 ->`. Learning must build inputs with `observe`.
2. **Precise search and training rules.** Tie-break by node id, check `solved` on pop, budget = expansions, terminal nodes cost nothing, no node merging; rollouts keep going past the first singleton, store original masks, keep `G` across rounds.
3. **Checkpoint metadata.** Config, vocabulary, action order, horizon, seed and metrics saved with the weights; incompatible checkpoints raise `ValueError` (API: 503).
