# pral-nano

The demo goal is to prove `P -> P` and show which actions a tiny Transformer considered at each step. The policy learns from its own attempts using a method adapted from [Ota, Osa and Harada](https://arxiv.org/abs/2606.28747).

This branch contains the project scaffold. [AGENTS.md](AGENTS.md) defines the interfaces, roles and demo milestones.

## Set up

Use Python 3.11 and Node 20. From the repository root, run

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
pytest -q
```

## Work in parallel

- Claude Code owns `core/` and `api/`. Re-export the logic functions from `core/__init__.py` and verify each winning path in the API.
- Codex owns `learning/`. Start with `load_policy(None)` for uniform search. Training will write `checkpoints/policy.pt` locally.
- Antigravity owns `frontend/`. Use [the shared fixture](fixtures/search_response.json) until the API is ready. It illustrates a one-step search for `P -> (Q -> P)` with horizon 1. The probabilities and verification flag are sample data.

## Run the demo once integrated

Start the server with `uvicorn api.main:app --port 8000`. The frontend uses `http://localhost:5173`. To exercise the API directly, run

```sh
curl -X POST http://localhost:8000/api/search \
  -H 'Content-Type: application/json' \
  -d '{"goal":"P -> P","horizon":7,"budget":256}'
```

Compare the number of expansion events for the trained and uniform policies. Highlight the winning path only after verification.
