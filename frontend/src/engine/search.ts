// Port of learning/search.py: best-first, priority = summed log-prob, ties by ascending id.

import { ACTIONS, EMPTY, mask, render, solved, step, verify, type F, type State } from "./logic";

export type Policy = { probs(stack: F[], goal: F, remaining: number, mask: boolean[]): number[] };

export const uniform: Policy = {
  probs: (_s, _g, _r, m) => {
    const n = m.filter(Boolean).length;
    return m.map((ok) => (ok ? 1 / n : 0));
  },
};

type Node = { id: number; parent: number | null; action: string | null; p: number; stack: string[] };
type Event = { expand: number; mask: boolean[]; probs: number[]; children: number[] };
export type SearchResult = {
  status: "solved" | "cutoff" | "exhausted";
  nodes: Node[];
  events: Event[];
  proof: { node_ids: number[]; actions: string[]; verified: boolean } | null;
};

/** Min-heap on (-score, id). */
class Frontier {
  private h: [number, number][] = [];
  get size() { return this.h.length; }
  private less = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  push(x: [number, number]) {
    const h = this.h;
    h.push(x);
    for (let i = h.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!this.less(h[i], h[p])) break;
      [h[i], h[p]] = [h[p], h[i]];
      i = p;
    }
  }
  pop(): [number, number] {
    const h = this.h, top = h[0], last = h.pop()!;
    if (h.length) {
      h[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < h.length && this.less(h[l], h[m])) m = l;
        if (r < h.length && this.less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top;
  }
}

/** Yields to the event loop every `yieldEvery` expansions so the page stays responsive. */
export async function search(goal: F, policy: Policy, horizon = 7, budget = 256, signal?: AbortSignal, yieldEvery = 8): Promise<SearchResult> {
  const states: State[] = [EMPTY], depth = [0], score = [0];
  const nodes: Node[] = [{ id: 0, parent: null, action: null, p: 1.0, stack: [] }];
  const events: Event[] = [];
  const frontier = new Frontier();
  frontier.push([-0, 0]);
  let status: SearchResult["status"] = "exhausted", found: number | null = null;

  while (frontier.size) {
    const [, nid] = frontier.pop();
    const state = states[nid];
    if (solved(state, goal)) { status = "solved"; found = nid; break; }
    const remaining = horizon - depth[nid];
    const m = mask(state, remaining);
    if (!m.some(Boolean)) continue;
    if (events.length >= budget) { status = "cutoff"; break; }
    if (events.length % yieldEvery === yieldEvery - 1) {
      await new Promise((r) => setTimeout(r, 0));
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    }
    const probs = policy.probs(state.stack, goal, remaining, m);
    const children: number[] = [];
    ACTIONS.forEach((action, i) => {
      if (!m[i]) return;
      const cid = nodes.length, child = step(state, action)!, p = probs[i];
      states.push(child);
      depth.push(depth[nid] + 1);
      score.push(score[nid] + (p > 0 ? Math.log(p) : -Infinity));
      nodes.push({ id: cid, parent: nid, action, p, stack: child.stack.map(render) });
      frontier.push([-score[cid], cid]);
      children.push(cid);
    });
    events.push({ expand: nid, mask: m, probs: probs.map((p, i) => (m[i] ? p : 0)), children });
  }

  let proof: SearchResult["proof"] = null;
  if (found !== null) {
    const path = [found];
    while (nodes[path[path.length - 1]].parent !== null) path.push(nodes[path[path.length - 1]].parent!);
    path.reverse();
    const actions = path.slice(1).map((i) => nodes[i].action!);
    proof = { node_ids: path, actions, verified: verify(goal, actions) };
  }
  return { status, nodes, events, proof };
}
