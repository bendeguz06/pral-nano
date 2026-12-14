import { describe, expect, it } from "vitest";
import hand from "../../fixtures/search_response.json";
import cutoff from "../../fixtures/uniform_cutoff_p_implies_p.json";
import solved from "../../fixtures/uniform_solved_p_implies_p.json";
import {
  CARD_H,
  CARD_W,
  classify,
  eventChildMismatches,
  expandedIds,
  layoutTrace,
  displayStack,
  exploredIds,
  proofHighlight,
  uniformBaseline,
  validateTrace,
  visibleIds,
  type Trace,
} from "./trace";

const fixtures: Record<string, Trace> = {
  hand: validateTrace(hand),
  cutoff: validateTrace(cutoff),
  solved: validateTrace(solved),
};

describe("expanded vs frontier", () => {
  it("hand fixture: only the root is expanded", () => {
    expect(classify(fixtures.hand)).toEqual(["expanded", "frontier", "frontier", "frontier"]);
  });

  it.each(Object.entries(fixtures))("%s: expanded iff some event expands it", (_, t) => {
    const kinds = classify(t);
    const expanders = new Set(t.events.map((e) => e.expand));
    t.nodes.forEach((n) => expect(kinds[n.id]).toBe(expanders.has(n.id) ? "expanded" : "frontier"));
    expect(kinds.filter((k) => k === "expanded").length).toBe(t.events.length);
  });

  it("solved fixture: the proof's last node is popped, not expanded", () => {
    const last = fixtures.solved.proof!.node_ids.at(-1)!;
    expect(classify(fixtures.solved)[last]).toBe("frontier");
  });

  it("replay prefix: nothing beyond the first k events counts as expanded or visible", () => {
    const t = fixtures.solved;
    expect([...expandedIds(t, 0)]).toEqual([]);
    expect([...visibleIds(t, 0)]).toEqual([0]);
    expect([...visibleIds(t, 1)].sort((a, b) => a - b)).toEqual([0, ...t.events[0].children]);
    expect(visibleIds(t).size).toBe(t.nodes.length);
  });
});

describe("proof highlight", () => {
  it("equals proof.node_ids on the solved fixture", () => {
    const h = proofHighlight(fixtures.solved);
    expect([...h]).toEqual(fixtures.solved.proof!.node_ids);
    expect(h.size).toBe(8);
  });

  it("does not highlight a rejected proof", () => {
    const t = structuredClone(fixtures.solved);
    t.proof!.verified = false;
    expect(proofHighlight(t).size).toBe(0);
  });

  it("is empty on the cutoff fixture", () => {
    expect(proofHighlight(fixtures.cutoff).size).toBe(0);
  });
});

describe("events", () => {
  it.each(Object.entries(fixtures))("%s: children match non-zero probs in action order", (_, t) => {
    expect(eventChildMismatches(t)).toEqual([]);
  });

  it("detects a mismatch", () => {
    const t = structuredClone(fixtures.hand);
    t.events[0].children = [2, 1, 3];
    expect(eventChildMismatches(t)).toHaveLength(1);
  });
});

describe("layout", () => {
  it("reserves space for probabilities above nodes in portrait mode", () => {
    const t = fixtures.solved;
    const keep = exploredIds(t);
    const portrait = layoutTrace(t, keep, true);
    expect(portrait.width).toBeLessThan(layoutTrace(t, keep).width);
    const columns = new Map<number, number[]>();
    for (const id of keep) {
      const x = portrait.x[id];
      const parent = t.nodes[id].parent;
      if (parent !== null) expect(x - portrait.x[parent]).toBeGreaterThan(CARD_W);
      const rows = columns.get(x) ?? [];
      rows.push(portrait.y[id]);
      columns.set(x, rows);
    }
    for (const rows of columns.values()) {
      rows.sort((a, b) => a - b);
      for (let i = 1; i < rows.length; i++) expect(rows[i] - rows[i - 1]).toBeGreaterThanOrEqual(CARD_H + 16);
    }
  });

  it("one column per depth, no two nodes on the same spot", () => {
    const t = fixtures.solved;
    const l = layoutTrace(t);
    const seen = new Set(t.nodes.map((n) => `${l.x[n.id]},${l.y[n.id]}`));
    expect(seen.size).toBe(t.nodes.length);
    t.nodes.forEach((n) => {
      if (n.parent !== null) expect(l.x[n.id]).toBeGreaterThan(l.x[n.parent]);
    });
  });
});

describe("validateTrace", () => {
  it("rejects a solved trace with no proof", () => {
    expect(() => validateTrace({ ...fixtures.hand, proof: null })).toThrow(/without proof/);
  });
});

describe("uniform baseline", () => {
  const known = { "P -> P": 309 };
  it("matches the same goal regardless of spacing", () => {
    expect(uniformBaseline("P->P", known)).toBe(309);
  });
  it("shows nothing for other goals", () => {
    expect(uniformBaseline("P -> (Q -> Q)", known)).toBeNull();
    expect(uniformBaseline(null, known)).toBeNull();
  });
});

describe("displayStack", () => {
  it("renames variables to letters across the whole stack", () => {
    expect(displayStack(["x3 -> x7 -> x3", "x7 -> ~x9"])).toEqual(["A → B → A", "B → ¬C"]);
  });
});

describe("explored layout", () => {
  it("keeps expanded nodes and the proof path, drops untouched candidates", () => {
    const t = fixtures.solved;
    const keep = exploredIds(t);
    expect(keep.size).toBeLessThan(t.nodes.length);
    for (const id of t.proof!.node_ids) expect(keep.has(id)).toBe(true);
    const l = layoutTrace(t, keep);
    for (const id of keep) expect(l.x[id]).toBeTypeOf("number");
  });
});
