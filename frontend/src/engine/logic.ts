// Port of core/ (formula, unification, axioms, environment). It must match Python
// exactly, including unification order, because rendered stacks are compared in parity tests.

export type F =
  | { k: "var"; n: number }
  | { k: "not"; a: F }
  | { k: "imp"; a: F; b: F };
export type State = { stack: F[]; next: number };

export const ACTIONS = ["Ax1", "Ax2", "Ax3", "MP"] as const;
export type Action = (typeof ACTIONS)[number];
export const EMPTY: State = { stack: [], next: 0 };

const v = (n: number): F => ({ k: "var", n });
const neg = (a: F): F => ({ k: "not", a });
const imp = (a: F, b: F): F => ({ k: "imp", a, b });

export function eq(x: F, y: F): boolean {
  if (x.k !== y.k) return false;
  if (x.k === "var") return x.n === (y as typeof x).n;
  if (x.k === "not") return eq(x.a, (y as typeof x).a);
  return eq(x.a, (y as typeof x).a) && eq(x.b, (y as typeof x).b);
}

// ---------------------------------------------------------------- parse / render

const TOKEN = /\s*(->|~|\(|\)|x\d+|[A-Z])/y;

export function tokenize(text: string): string[] {
  const out: string[] = [];
  text = text.replace(/\s+$/, "");
  let pos = 0;
  while (pos < text.length) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`unexpected character at ${pos}: '${text.slice(pos)}'`);
    out.push(m[1]);
    pos = TOKEN.lastIndex;
  }
  return out;
}

/** Same grammar and variable numbering as core.parse. Throws Error on bad input. */
export function parse(text: string): F {
  const toks = tokenize(text);
  if (!toks.length) throw new Error("empty formula");
  const letters = new Map<string, number>();
  let pos = 0;
  const peek = () => (pos < toks.length ? toks[pos] : null);
  const eat = (tok?: string) => {
    const t = peek();
    if (t === null || (tok !== undefined && t !== tok))
      throw new Error(`expected ${tok ?? "a token"}, got ${t === null ? "end of formula" : `'${t}'`}`);
    pos++;
    return t;
  };
  const implication = (): F => {
    const left = unary();
    if (peek() === "->") {
      eat("->");
      return imp(left, implication());
    }
    return left;
  };
  const unary = (): F => {
    const t = peek();
    if (t === "~") { eat(); return neg(unary()); }
    if (t === "(") { eat(); const f = implication(); eat(")"); return f; }
    if (t !== null && t[0] === "x") { eat(); return v(parseInt(t.slice(1), 10)); }
    if (t !== null && /^[A-Z]$/.test(t)) {
      eat();
      if (!letters.has(t)) letters.set(t, letters.size);
      return v(letters.get(t)!);
    }
    if (t === null) throw new Error("formula ends too early");
    throw new Error(`unexpected token '${t}'`);
  };
  const f = implication();
  if (pos !== toks.length) throw new Error(`trailing tokens: ${toks.slice(pos).join(" ")}`);
  return f;
}

export function render(f: F): string {
  if (f.k === "var") return `x${f.n}`;
  if (f.k === "not") {
    const inner = render(f.a);
    return f.a.k === "imp" ? `~(${inner})` : `~${inner}`;
  }
  const left = render(f.a);
  return `${f.a.k === "imp" ? `(${left})` : left} -> ${render(f.b)}`;
}

function rpnInto(f: F, names: Map<number, number>, out: string[]) {
  if (f.k === "var") {
    if (!names.has(f.n)) names.set(f.n, names.size);
    out.push(`V${names.get(f.n)}`);
  } else if (f.k === "not") {
    rpnInto(f.a, names, out);
    out.push("~");
  } else {
    rpnInto(f.a, names, out);
    rpnInto(f.b, names, out);
    out.push("->");
  }
}

export function rpn(f: F): string[] {
  const out: string[] = [];
  rpnInto(f, new Map(), out);
  return out;
}

export function observe(stack: F[], goal: F): string[] {
  const names = new Map<number, number>();
  const out: string[] = [];
  for (const f of stack) {
    rpnInto(f, names, out);
    out.push("SEP");
  }
  out.push("GOAL");
  rpnInto(goal, new Map(), out);
  return out;
}

export function variables(f: F, out = new Set<number>()): Set<number> {
  if (f.k === "var") out.add(f.n);
  else if (f.k === "not") variables(f.a, out);
  else { variables(f.a, out); variables(f.b, out); }
  return out;
}

// ---------------------------------------------------------------- unification

type Subst = Map<number, F>;

function walk(f: F, s: Subst): F {
  while (f.k === "var" && s.has(f.n)) f = s.get(f.n)!;
  return f;
}

export function apply(f: F, s: Subst): F {
  f = walk(f, s);
  if (f.k === "var") return f;
  if (f.k === "not") return neg(apply(f.a, s));
  return imp(apply(f.a, s), apply(f.b, s));
}

function occurs(n: number, f: F, s: Subst): boolean {
  f = walk(f, s);
  if (f.k === "var") return f.n === n;
  if (f.k === "not") return occurs(n, f.a, s);
  return occurs(n, f.a, s) || occurs(n, f.b, s);
}

/** Mirrors core.unification.unify: LIFO work list, var-left binds first. */
export function unify(a: F, b: F): Subst | null {
  const s: Subst = new Map();
  const todo: [F, F][] = [[a, b]];
  while (todo.length) {
    let [x, y] = todo.pop()!;
    x = walk(x, s);
    y = walk(y, s);
    if (eq(x, y)) continue;
    if (x.k === "var") {
      if (occurs(x.n, y, s)) return null;
      s.set(x.n, y);
    } else if (y.k === "var") {
      todo.push([y, x]);
    } else if (x.k === "not" && y.k === "not") {
      todo.push([x.a, y.a]);
    } else if (x.k === "imp" && y.k === "imp") {
      todo.push([x.a, y.a], [x.b, y.b]);
    } else {
      return null;
    }
  }
  return s;
}

// ---------------------------------------------------------------- environment

const AXIOMS: Record<string, (n: number) => [F, number]> = {
  Ax1: (n) => [imp(v(n), imp(v(n + 1), v(n))), n + 2],
  Ax2: (n) => {
    const [a, b, c] = [v(n), v(n + 1), v(n + 2)];
    return [imp(imp(a, imp(b, c)), imp(imp(a, b), imp(a, c))), n + 3];
  },
  Ax3: (n) => [imp(imp(neg(v(n)), neg(v(n + 1))), imp(v(n + 1), v(n))), n + 2],
};

export function step(state: State, action: string): State | null {
  const ax = AXIOMS[action];
  if (ax) {
    const [f, next] = ax(state.next);
    return { stack: [...state.stack, f], next };
  }
  if (action !== "MP") throw new Error(`unknown action ${action}`);
  const st = state.stack;
  if (st.length < 2) return null;
  const below = st[st.length - 2];
  const top = st[st.length - 1];
  if (top.k !== "imp") return null;
  const s = unify(top.a, below);
  if (s === null) return null;
  return { stack: [...st.slice(0, -2), top.b].map((f) => apply(f, s)), next: state.next };
}

export function mask(state: State, remaining: number): boolean[] {
  return ACTIONS.map((a) => {
    const n = step(state, a);
    return n !== null && n.stack.length - 1 <= remaining - 1;
  });
}

export const alphaEqual = (a: F, b: F) => rpn(a).join(" ") === rpn(b).join(" ");

export const solved = (state: State, goal: F) => state.stack.length === 1 && alphaEqual(state.stack[0], goal);

export function verify(goal: F, actions: string[]): boolean {
  let s: State | null = EMPTY;
  for (const a of actions) {
    if (!(ACTIONS as readonly string[]).includes(a)) return false;
    s = step(s, a);
    if (s === null) return false;
  }
  return solved(s, goal);
}

/** Classical truth value of f under row (variable index -> value). */
export function evaluate(f: F, row: Map<number, boolean>): boolean {
  if (f.k === "var") return row.get(f.n)!;
  if (f.k === "not") return !evaluate(f.a, row);
  return !evaluate(f.a, row) || evaluate(f.b, row);
}
