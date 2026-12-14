import { validateTrace, type Trace } from "./trace";
import { browserCheck, browserSearch, EngineError } from "./engine";

/** VITE_ENGINE=browser: search and goal checks run in the page; no server needed. */
export const IN_BROWSER = import.meta.env.VITE_ENGINE === "browser";

export const API_URL = "http://localhost:8000/api/search";

export type LiveResult = { trace: Trace; policy: string | null };

export class ApiError extends Error {
  constructor(public status: number | null, message: string) {
    super(message);
  }
}

function detailText(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d) => d?.msg ?? JSON.stringify(d)).join("; ");
  return JSON.stringify(detail);
}

/** POST /api/search. Throws ApiError on any failure; never substitutes other data. */
export type PolicyChoice = "auto" | "checkpoint" | "uniform";

export async function searchLive(
  goal: string,
  horizon = 7,
  budget = 256,
  signal?: AbortSignal,
  policy?: PolicyChoice,
): Promise<LiveResult> {
  if (IN_BROWSER) {
    try {
      const r = await browserSearch(goal, horizon, budget, policy, signal);
      return { trace: validateTrace(r.trace), policy: r.policy };
    } catch (e) {
      if (e instanceof EngineError) throw new ApiError(e.status, (e.status === 400 ? "Goal does not parse: " : "") + e.message);
      throw e;
    }
  }
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(policy ? { goal, horizon, budget, policy } : { goal, horizon, budget }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(null, `Cannot reach ${API_URL}. Is uvicorn running on port 8000?`);
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = detailText((await res.json()).detail);
    } catch {
      /* body was not JSON */
    }
    const what =
      res.status === 400 ? "Goal does not parse" :
      res.status === 503 ? "No policy available yet" :
      `HTTP ${res.status}`;
    throw new ApiError(res.status, `${what}: ${detail}`);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiError(res.status, "Response body is not JSON");
  }
  try {
    return { trace: validateTrace(body), policy: res.headers.get("X-Policy") };
  } catch (e) {
    throw new ApiError(res.status, (e as Error).message);
  }
}

export const CHECK_URL = API_URL.replace(/\/search$/, "/check");

export type Check = {
  ok: boolean;
  wellFormed: boolean;
  error?: string;
  canonical?: string;
  variables?: string[];
  tautology?: boolean | null;
  countermodel?: Record<string, boolean>;
};

/** Typed symbols (→, ¬) to the ASCII syntax core.parse reads. */
export function toAscii(goal: string): string {
  return goal.replace(/→/g, "->").replace(/¬/g, "~").trim();
}

/** POST /api/check: does the goal parse in Python, and is it a tautology? */
export async function checkGoal(goal: string, signal?: AbortSignal): Promise<Check> {
  if (IN_BROWSER) return browserCheck(toAscii(goal)) as Check;
  let res: Response;
  try {
    res = await fetch(CHECK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goal: toAscii(goal) }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(null, `Cannot reach ${CHECK_URL}. Is uvicorn running on port 8000?`);
  }
  if (!res.ok) throw new ApiError(res.status, `Check failed: HTTP ${res.status}`);
  return (await res.json()) as Check;
}
