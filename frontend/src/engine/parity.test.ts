import { describe, expect, it } from "vitest";
import runs from "./parity.json";
import { browserCheck } from "./index";
import { parse } from "./logic";
import { Model, type ModelMeta } from "./model";
import { search, uniform } from "./search";

// node:fs via a computed specifier: the frontend has no @types/node.
const fsName = "node:fs";
const { readFileSync } = await import(/* @vite-ignore */ fsName);
const dir = new URL("../../public/model/", import.meta.url);
const meta = JSON.parse(readFileSync(new URL("policy.json", dir), "utf8")) as ModelMeta;
const bin = readFileSync(new URL("policy.bin", dir));
const model = new Model(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("browser engine matches Python search", () => {
  for (const r of runs as any[]) {
    it(`${r.policy} ${r.goal} h=${r.horizon} b=${r.budget}`, async () => {
      const out = await search(parse(r.goal), r.policy === "uniform" ? uniform : model, r.horizon, r.budget);
      const py = r.trace;
      if (r.policy === "uniform") {
        expect(out).toEqual(py);
        return;
      }
      expect(out.status).toBe(py.status);
      expect(out.proof).toEqual(py.proof);
      expect(out.nodes.map(({ p, ...n }) => n)).toEqual(py.nodes.map(({ p, ...n }: any) => n));
      out.nodes.forEach((n, i) => expect(n.p).toBeCloseTo(py.nodes[i].p, 4));
      expect(out.events.map(({ probs, ...e }) => e)).toEqual(py.events.map(({ probs, ...e }: any) => e));
    });
  }
});

describe("browser goal check", () => {
  it("matches /api/check", () => {
    expect(browserCheck("P -> P")).toMatchObject({ ok: true, tautology: true, canonical: "x0 -> x0", variables: ["P"] });
    expect(browserCheck("P -> Q")).toMatchObject({ ok: false, tautology: false, countermodel: { P: true, Q: false } });
    expect(browserCheck("P -> ")).toMatchObject({ ok: false, wellFormed: false });
  });
});
