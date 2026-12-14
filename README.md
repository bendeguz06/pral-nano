# pral-nano

A small Transformer that learns to find proofs.

It ranks the next steps of a proof in a Hilbert-style system, a best-first search follows the ranking, and a symbolic verifier checks every proof it returns. It learns only from its own proof attempts.

pral-nano is a from-scratch implementation of the self-supervised theorem discovery method of Ota, Osa and Harada ([arXiv:2606.28747](https://arxiv.org/abs/2606.28747)). It is not affiliated with the authors.

## Status

The proof engine and the search API are written and tested. The learning loop and the viewer are in progress. The `demo` branch holds the demo build.

## Hilbert axioms

A proof is a sequence of actions on a stack of formulas. The stack starts empty. Each axiom pushes a fresh instance of its schema.

1. Ax1: `A -> (B -> A)`
2. Ax2: `(A -> (B -> C)) -> ((A -> B) -> (A -> C))`
3. Ax3: `(~A -> ~B) -> (B -> A)`

### Modus ponens

MP takes the top formula `X -> Y` and the formula below it. It unifies `X` with that formula, with an occurs check, and replaces both by `Y`. The substitution applies to the whole stack. A goal is proved when exactly one formula remains and it equals the goal up to renaming of variables.

## How it works

### 1. Explore

Random legal rollouts run from the empty stack. No proofs are given in advance.

### 2. Relabel

Every single-formula stack reached along the way becomes a goal, and the actions that reached it become its proof.

### 3. Train

A small Transformer reads the stack and the goal and predicts the next action. Illegal actions are masked before the softmax.

### 4. Iterate

The policy replaces random rollouts and the loop repeats.

### 5. Search

Best-first search expands the node with the highest summed log-probability. The API replays every proof from scratch through the verifier. The search never marks its own proofs as verified.

## Install and test

Python 3.11.

    python3.11 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    .venv/bin/python -m pytest -q

## Repository layout

1. `core/`: formulas, unification, axioms, masks and the verifier. Standard library only.
2. `learning/`: policy, training and best-first search.
3. `api/`: the FastAPI route.
4. `frontend/`: the viewer.

[AGENTS.md](AGENTS.md) is the contract between the parts. [CONTRACT_CHANGES.md](CONTRACT_CHANGES.md) records changes to it. [SPEC.md](SPEC.md) is background reading.

## Contact

[bendeguz06.github.io](https://bendeguz06.github.io) · [GitHub](https://github.com/bendeguz06)
