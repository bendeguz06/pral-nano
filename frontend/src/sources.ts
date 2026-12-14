import hand from "../../fixtures/search_response.json";
import cutoff from "../../fixtures/uniform_cutoff_p_implies_p.json";
import solved from "../../fixtures/uniform_solved_p_implies_p.json";
import { validateTrace, type Trace } from "./trace";

export type Fixture = { label: string; goal: string | null; policy: string; trace: Trace };

export const FIXTURES = {
  solved: {
    label: "Fixture: uniform policy, P -> P, solved",
    goal: "P -> P",
    policy: "uniform",
    trace: validateTrace(solved),
  },
  cutoff: {
    label: "Fixture: uniform policy, P -> P, cutoff at 256",
    goal: "P -> P",
    policy: "uniform",
    trace: validateTrace(cutoff),
  },
  hand: {
    label: "Fixture: hand-written 4-node sample",
    goal: null, // fake one-step proof, not a real goal
    policy: "hand-written",
    trace: validateTrace(hand),
  },
} satisfies Record<string, Fixture>;

export type FixtureId = keyof typeof FIXTURES;
export type SourceId = FixtureId | "live";

/** Uniform-policy expansion counts for goals we have a real uniform trace for. */
export const UNIFORM_BASELINE: Record<string, number> = {
  "P -> P": FIXTURES.solved.trace.events.length,
};
