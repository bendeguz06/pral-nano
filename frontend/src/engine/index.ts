// In-browser replacement for POST /api/search and POST /api/check (VITE_ENGINE=browser).

import { evaluate, parse, render, tokenize, variables } from "./logic";
import { Model, type ModelMeta } from "./model";
import { search, uniform, type SearchResult } from "./search";

let modelPromise: Promise<Model | null> | null = null;

/** policy.json + policy.bin from public/model/, or null if they are not deployed. */
export function loadModel(): Promise<Model | null> {
  const base = import.meta.env.BASE_URL;
  modelPromise ??= (async () => {
    const [m, b] = await Promise.all([fetch(`${base}model/policy.json`), fetch(`${base}model/policy.bin`)]);
    if (!m.ok || !b.ok) return null;
    const meta = (await m.json()) as ModelMeta;
    if (meta.actions.join() !== "Ax1,Ax2,Ax3,MP") throw new Error("model has a different action order");
    return new Model(meta, await b.arrayBuffer());
  })();
  return modelPromise;
}

export class EngineError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function browserSearch(
  goalText: string, horizon: number, budget: number, policy: "auto" | "checkpoint" | "uniform" = "auto", signal?: AbortSignal,
): Promise<{ trace: SearchResult; policy: string }> {
  let goal;
  try {
    goal = parse(goalText);
  } catch (e) {
    throw new EngineError(400, `cannot parse goal: ${(e as Error).message}`);
  }
  const model = policy === "uniform" ? null : await loadModel();
  if (policy === "checkpoint" && !model) throw new EngineError(503, "policy unavailable: no model files deployed");
  const kind = model ? "checkpoint" : "uniform";
  const trace = await search(goal, model ?? uniform, horizon, budget, signal);
  return { trace, policy: kind };
}

/** Same answer as POST /api/check: well formed, and a tautology (else no proof exists). */
export function browserCheck(text: string) {
  let goal;
  try {
    goal = parse(text);
  } catch (e) {
    return { ok: false, wellFormed: false, error: (e as Error).message };
  }
  const names = new Map<number, string>();
  const letters = new Map<string, number>();
  for (const t of tokenize(text)) {
    if (t[0] === "x") { const n = parseInt(t.slice(1), 10); if (!names.has(n)) names.set(n, t); }
    else if (/^[A-Z]$/.test(t)) {
      if (!letters.has(t)) letters.set(t, letters.size);
      const n = letters.get(t)!;
      if (!names.has(n)) names.set(n, t);
    }
  }
  const vs = [...variables(goal)].sort((a, b) => a - b);
  const out = { wellFormed: true, canonical: render(goal), variables: vs.map((v) => names.get(v)!) };
  if (vs.length > 12) return { ...out, ok: true, tautology: null };
  for (let bits = 0; bits < 1 << vs.length; bits++) {
    const row = new Map(vs.map((v, i) => [v, Boolean((bits >> i) & 1)]));
    if (!evaluate(goal, row)) {
      const countermodel = Object.fromEntries(vs.map((v) => [names.get(v)!, row.get(v)!]));
      return { ...out, ok: false, tautology: false, countermodel, error: "not a tautology, so no proof exists" };
    }
  }
  return { ...out, ok: true, tautology: true };
}
