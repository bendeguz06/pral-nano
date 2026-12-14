// Forward pass of learning/model.py:PolicyNet in plain TypeScript (batch of one, no padding).
// Weights come from `python -m learning.export` (policy.json + policy.bin, float32 LE).

import { observe, type F } from "./logic";

export type ModelMeta = {
  config: { vocab_size: number; max_len: number; d_model: number; n_layers: number; n_heads: number; d_ff: number; n_actions: number };
  vocab: string[];
  actions: string[];
  horizon: number;
  seed: number;
  metrics: unknown;
  tensors: Record<string, { offset: number; shape: number[] }>;
};

export class Model {
  private w: Record<string, Float32Array> = {};
  private index: Map<string, number>;

  constructor(public meta: ModelMeta, buf: ArrayBuffer) {
    const all = new Float32Array(buf);
    for (const [name, t] of Object.entries(meta.tensors)) {
      const n = t.shape.reduce((a, b) => a * b, 1);
      this.w[name] = all.subarray(t.offset, t.offset + n);
    }
    this.index = new Map(meta.vocab.map((t, i) => [t, i]));
  }

  /** Token and segment ids for CLS + observe + R<remaining>, as learning/tokenizer.encode. */
  encode(stack: F[], goal: F, remaining: number): [number[], number[]] {
    const toks = ["CLS", ...observe(stack, goal), `R${remaining}`];
    if (toks.length > this.meta.config.max_len) throw new Error(`input has ${toks.length} tokens, max ${this.meta.config.max_len}`);
    const ids = toks.map((t) => {
      const i = this.index.get(t);
      if (i === undefined) throw new Error(`token '${t}' not in vocabulary`);
      return i;
    });
    let seg = 0;
    const segs = toks.map((t) => (seg = t === "GOAL" ? 1 : t[0] === "R" ? 2 : seg));
    return [ids, segs];
  }

  /** Unmasked logits in ACTIONS order. */
  logits(stack: F[], goal: F, remaining: number): number[] {
    const { d_model: d, n_layers, n_heads, d_ff } = this.meta.config;
    const [ids, segs] = this.encode(stack, goal, remaining);
    const T = ids.length;
    const W = this.w;
    let x = new Float32Array(T * d);
    for (let t = 0; t < T; t++)
      for (let j = 0; j < d; j++)
        x[t * d + j] = W["tok.weight"][ids[t] * d + j] + W["pos.weight"][t * d + j] + W["seg.weight"][segs[t] * d + j];

    for (let l = 0; l < n_layers; l++) {
      const p = `encoder.layers.${l}.`;
      // x = x + SelfAttn(LN1(x))
      const h = layerNorm(x, T, d, W[p + "norm1.weight"], W[p + "norm1.bias"]);
      const qkv = linear(h, T, d, 3 * d, W[p + "self_attn.in_proj_weight"], W[p + "self_attn.in_proj_bias"]);
      const att = attention(qkv, T, d, n_heads);
      const o = linear(att, T, d, d, W[p + "self_attn.out_proj.weight"], W[p + "self_attn.out_proj.bias"]);
      for (let i = 0; i < x.length; i++) x[i] += o[i];
      // x = x + FF(LN2(x))
      const h2 = layerNorm(x, T, d, W[p + "norm2.weight"], W[p + "norm2.bias"]);
      const f1 = linear(h2, T, d, d_ff, W[p + "linear1.weight"], W[p + "linear1.bias"]);
      for (let i = 0; i < f1.length; i++) if (f1[i] < 0) f1[i] = 0;
      const f2 = linear(f1, T, d_ff, d, W[p + "linear2.weight"], W[p + "linear2.bias"]);
      for (let i = 0; i < x.length; i++) x[i] += f2[i];
    }
    const cls = layerNorm(x.subarray(0, d), 1, d, W["norm.weight"], W["norm.bias"]);
    return Array.from(linear(cls, 1, d, this.meta.config.n_actions, W["head.weight"], W["head.bias"]));
  }

  /** Masked softmax; illegal actions are exactly 0. */
  probs(stack: F[], goal: F, remaining: number, mask: boolean[]): number[] {
    const z = this.logits(stack, goal, remaining);
    const m = Math.max(...z.filter((_, i) => mask[i]));
    const e = z.map((v, i) => (mask[i] ? Math.exp(v - m) : 0));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / s);
  }
}

function layerNorm(x: Float32Array, T: number, d: number, g: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(T * d);
  for (let t = 0; t < T; t++) {
    let mean = 0, varr = 0;
    for (let j = 0; j < d; j++) mean += x[t * d + j];
    mean /= d;
    for (let j = 0; j < d; j++) { const c = x[t * d + j] - mean; varr += c * c; }
    const inv = 1 / Math.sqrt(varr / d + 1e-5);
    for (let j = 0; j < d; j++) out[t * d + j] = (x[t * d + j] - mean) * inv * g[j] + b[j];
  }
  return out;
}

/** y = x W^T + b with W of shape (out, inp), as torch.nn.Linear. */
function linear(x: Float32Array, T: number, inp: number, outD: number, W: Float32Array, b: Float32Array): Float32Array {
  const y = new Float32Array(T * outD);
  for (let t = 0; t < T; t++) {
    const xo = t * inp;
    for (let o = 0; o < outD; o++) {
      let s = b[o];
      const wo = o * inp;
      for (let i = 0; i < inp; i++) s += x[xo + i] * W[wo + i];
      y[t * outD + o] = s;
    }
  }
  return y;
}

/** Multi-head scaled dot-product attention over packed q|k|v rows of width 3d. */
function attention(qkv: Float32Array, T: number, d: number, H: number): Float32Array {
  const dh = d / H, scale = 1 / Math.sqrt(dh), out = new Float32Array(T * d), sc = new Float64Array(T);
  for (let h = 0; h < H; h++) {
    for (let i = 0; i < T; i++) {
      const q = i * 3 * d + h * dh;
      let mx = -Infinity;
      for (let j = 0; j < T; j++) {
        const k = j * 3 * d + d + h * dh;
        let s = 0;
        for (let c = 0; c < dh; c++) s += qkv[q + c] * qkv[k + c];
        sc[j] = s * scale;
        if (sc[j] > mx) mx = sc[j];
      }
      let sum = 0;
      for (let j = 0; j < T; j++) { sc[j] = Math.exp(sc[j] - mx); sum += sc[j]; }
      for (let j = 0; j < T; j++) {
        const w = sc[j] / sum, vv = j * 3 * d + 2 * d + h * dh;
        for (let c = 0; c < dh; c++) out[i * d + h * dh + c] += w * qkv[vv + c];
      }
    }
  }
  return out;
}
