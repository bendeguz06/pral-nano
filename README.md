# pral-nano demo

A small Transformer proves `P -> P` from nothing but its own proof attempts.

The model ranks the next steps of a proof, a best-first search follows the ranking, and a symbolic verifier replays the proof it finds. The viewer shows every action the search considered and how likely the model thought it was.

This branch is the two-hour demo build. Development of the core continues on `main`. pral-nano is a from-scratch implementation of the self-supervised theorem discovery method of Ota, Osa and Harada ([arXiv:2606.28747](https://arxiv.org/abs/2606.28747)). It is not affiliated with the authors.

## Status

The proof engine and the search API are done and tested. The learning loop and the viewer are in progress. Until the learning module lands, `POST /api/search` answers 503 and does not substitute fixture data.

## Hilbert axioms

A proof is a sequence of actions on a stack of formulas. The stack starts empty. Each axiom pushes a fresh instance of its schema.

1. Ax1: `A -> (B -> A)`
2. Ax2: `(A -> (B -> C)) -> ((A -> B) -> (A -> C))`
3. Ax3: `(~A -> ~B) -> (B -> A)`

### Modus ponens

MP takes the top formula `X -> Y` and the formula below it. It unifies `X` with that formula, with an occurs check, and replaces both by `Y`. The substitution applies to the whole stack. A goal is proved when exactly one formula remains and it equals the goal up to renaming of variables.

`Ax1 Ax1 Ax2 MP MP` proves `P -> P` in five steps. The model is never shown this proof.

## How it works

### 1. Explore

Random legal rollouts run from the empty stack for up to seven actions.

### 2. Relabel

Every single-formula stack reached along the way becomes a goal, and the actions that reached it become its proof.

### 3. Train

A small Transformer reads the stack and the goal and predicts the next action. Illegal actions are masked before the softmax.

### 4. Iterate

The policy replaces random rollouts and the loop repeats for a fixed number of rounds.

### 5. Search

Best-first search for `P -> P` expands the node with the highest summed log-probability. The API replays the proof from scratch through the verifier, and the viewer highlights the verified path next to the expansion count of a uniform policy.

## Default parameters

1. Horizon: 7 actions
2. Search budget: 256 expansions
3. Model: at most 2 layers, width 64
4. Sampling temperature: 1
5. Seed: 0
6. Training time: under 5 minutes on a laptop CPU

## Run the demo

### 1. Install

Python 3.11 and Node 20.

    python3.11 -m venv .venv
    .venv/bin/pip install -r requirements.txt

### 2. Test

    .venv/bin/python -m pytest -q

### 3. Start the API

    .venv/bin/uvicorn api.main:app --port 8000

The API loads `checkpoints/policy.pt` if it exists and the uniform policy otherwise. The `X-Policy` response header says which one ran.

### 4. Search for P -> P

    curl -X POST localhost:8000/api/search -H 'content-type: application/json' -d '{"goal": "P -> P", "horizon": 7, "budget": 256}'

The response contains every node, every expansion with its four action probabilities, and the proof if one was found. Its format is in [AGENTS.md](AGENTS.md) and [fixtures/search_response.json](fixtures/search_response.json).

## Contact

[bendeguz06.github.io](https://bendeguz06.github.io) · [GitHub](https://github.com/bendeguz06)
