// Non-visual logic for search traces (AGENTS.md "HTTP API" response format).
import { stratify, tree } from "d3-hierarchy";

export const ACTIONS = ["Ax1", "Ax2", "Ax3", "MP"] as const;
export type Action = (typeof ACTIONS)[number];
export type Status = "solved" | "cutoff" | "exhausted";

export type TraceNode = {
  id: number;
  parent: number | null;
  action: Action | null;
  p: number;
  stack: string[];
};
export type TraceEvent = { expand: number; mask: boolean[]; probs: number[]; children: number[] };
export type Proof = { node_ids: number[]; actions: Action[]; verified: boolean };
export type Trace = { status: Status; nodes: TraceNode[]; events: TraceEvent[]; proof: Proof | null };

/** Shape check for data from the network. Throws with a readable message. */
export function validateTrace(x: unknown): Trace {
  const t = x as Trace;
  const fail = (why: string): never => {
    throw new Error(`malformed trace: ${why}`);
  };
  if (!t || typeof t !== "object") fail("not an object");
  if (!["solved", "cutoff", "exhausted"].includes(t.status)) fail(`unknown status ${JSON.stringify(t.status)}`);
  if (!Array.isArray(t.nodes) || t.nodes.length === 0) fail("no nodes");
  if (!Array.isArray(t.events)) fail("no events");
  t.nodes.forEach((n, i) => {
    if (n.id !== i) fail(`nodes[${i}].id is ${n.id}`);
    if (i === 0 ? n.parent !== null : !(typeof n.parent === "number" && n.parent < i))
      fail(`nodes[${i}].parent is ${n.parent}`);
    if (!Array.isArray(n.stack)) fail(`nodes[${i}].stack`);
  });
  t.events.forEach((e, i) => {
    if (!t.nodes[e.expand]) fail(`events[${i}].expand`);
    if (e.mask?.length !== 4 || e.probs?.length !== 4) fail(`events[${i}] mask/probs length`);
  });
  if (t.status === "solved" && !t.proof) fail("solved without proof");
  if (t.proof && t.proof.node_ids.some((id) => !t.nodes[id])) fail("proof references unknown node");
  return t;
}

/** Ids of nodes expanded by the first `upTo` events (default: all). */
export function expandedIds(trace: Trace, upTo = trace.events.length): Set<number> {
  return new Set(trace.events.slice(0, upTo).map((e) => e.expand));
}

export type NodeKind = "expanded" | "frontier";
export function classify(trace: Trace, upTo = trace.events.length): NodeKind[] {
  const done = expandedIds(trace, upTo);
  return trace.nodes.map((n) => (done.has(n.id) ? "expanded" : "frontier"));
}

/** Nodes that exist after the first `upTo` events: the root plus every child created so far. */
export function visibleIds(trace: Trace, upTo = trace.events.length): Set<number> {
  const s = new Set<number>([0]);
  for (const e of trace.events.slice(0, upTo)) for (const c of e.children) s.add(c);
  return s;
}

export function eventByNode(trace: Trace): Map<number, TraceEvent> {
  return new Map(trace.events.map((e) => [e.expand, e]));
}

/** Only highlight a path that passed independent replay. */
export function proofHighlight(trace: Trace): Set<number> {
  return trace.status === "solved" && trace.proof?.verified ? new Set(trace.proof.node_ids) : new Set();
}

/** Problems where an event's children do not match its non-zero probs in ACTIONS order. */
export function eventChildMismatches(trace: Trace): string[] {
  const out: string[] = [];
  trace.events.forEach((e, i) => {
    const want = ACTIONS.filter((_, k) => e.probs[k] > 0);
    const got = e.children.map((c) => trace.nodes[c]?.action);
    const parentsOk = e.children.every((c) => trace.nodes[c]?.parent === e.expand);
    if (want.join() !== got.join() || !parentsOk)
      out.push(`event ${i} (node ${e.expand}): probs say [${want}], children are [${got}]`);
  });
  return out;
}

export function depthOf(trace: Trace, id: number): number {
  let d = 0;
  for (let n = trace.nodes[id]; n.parent !== null; n = trace.nodes[n.parent]) d++;
  return d;
}

export const CARD_W = 52;
export const CARD_H = 24;
export const COL_W = CARD_W + 84;
export const ROW_H = 32;

export type Layout = { x: number[]; y: number[]; width: number; height: number; minY: number; narrow: boolean };

/** Left-to-right tidy tree, one column per depth. Computed once per trace. */
export function layoutTrace(trace: Trace, keep?: Set<number>, narrow = false): Layout {
  const nodes = keep ? trace.nodes.filter((n) => keep.has(n.id)) : trace.nodes;
  const root = stratify<TraceNode>()
    .id((n) => String(n.id))
    .parentId((n) => (n.parent === null ? null : String(n.parent)))(nodes);
  // On portrait screens each probability sits above its node, freeing horizontal space.
  tree<TraceNode>().nodeSize(narrow ? [48, 72] : [ROW_H, COL_W]).separation(() => 1)(root);
  const x: number[] = new Array(trace.nodes.length);
  const y: number[] = new Array(trace.nodes.length);
  let minY = Infinity;
  let maxY = -Infinity;
  let maxX = 0;
  root.each((h) => {
    const id = h.data.id;
    x[id] = h.y!; // d3 is top-down; swap axes for left-to-right
    y[id] = h.x!;
    minY = Math.min(minY, y[id]);
    maxY = Math.max(maxY, y[id]);
    maxX = Math.max(maxX, x[id]);
  });
  if (narrow) minY -= 16;
  return { x, y, minY, narrow, width: maxX + CARD_W, height: maxY - minY + CARD_H };
}

export function pct(p: number): string {
  if (p > 0 && p < 0.005) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

const normalizeGoal = (g: string) => g.replace(/\s+/g, "");

/** Uniform-policy expansion count for the same goal, only where we have a real trace. */
export function uniformBaseline(goal: string | null, known: Record<string, number>): number | null {
  if (goal === null) return null;
  for (const [g, n] of Object.entries(known)) if (normalizeGoal(g) === normalizeGoal(goal)) return n;
  return null;
}

/** Display form of a rendered formula: "->" as →, "~" as ¬. Text only, no semantics. */
export function pretty(f: string): string {
  return f.replace(/->/g, "→").replace(/~/g, "¬");
}

/** Nodes the search actually looked at: every expanded node plus the proof path. */
export function exploredIds(trace: Trace): Set<number> {
  const s = expandedIds(trace);
  s.add(0);
  for (const id of trace.proof?.node_ids ?? []) s.add(id);
  return s;
}

/** Letter for the n-th distinct variable: A..Z, then A1, B1, ... */
const letter = (n: number) => String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : "");

/** Readable stack: internal x0, x7, ... become A, B, ... by first appearance across the whole
 *  stack (shared variables stay shared), with → and ¬. */
export function displayStack(stack: string[]): string[] {
  const names = new Map<string, string>();
  return stack.map((f) =>
    pretty(f.replace(/x\d+/g, (v) => {
      if (!names.has(v)) names.set(v, letter(names.size));
      return names.get(v)!;
    })),
  );
}
