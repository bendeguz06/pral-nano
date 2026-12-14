import type { Action } from "./trace";

/** What each move does, in words the audience can follow. */
export const ACTION_INFO: Record<Action, { name: string; schema: string | null; what: string }> = {
  Ax1: {
    name: "Axiom 1",
    schema: "A → (B → A)",
    what: "Pushes a fresh copy of this axiom: a true statement stays true whatever else you assume.",
  },
  Ax2: {
    name: "Axiom 2",
    schema: "(A → (B → C)) → ((A → B) → (A → C))",
    what: "Pushes a fresh copy of this axiom: an implication can be passed through another one.",
  },
  Ax3: {
    name: "Axiom 3",
    schema: "(¬A → ¬B) → (B → A)",
    what: "Pushes a fresh copy of this axiom: contraposition, for goals with negation.",
  },
  MP: {
    name: "Modus ponens",
    schema: null,
    what: "Combines the top two items: from X and X → Y it keeps only Y. Letters are filled in so X matches.",
  },
};
