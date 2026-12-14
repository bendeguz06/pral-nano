import { memo, useEffect, useRef } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { CARD_H, CARD_W, pct, truncate, type Layout, type Trace } from "./trace";

type Props = {
  trace: Trace;
  layout: Layout;
  expanded: Set<number>;
  visible: Set<number>; // replay: nodes created so far
  current: number | null; // replay: node expanded by the latest event
  selected: number | null;
  proof: Set<number>; // empty: no highlight
  proofOk: boolean;
  onSelect: (id: number) => void;
};

const PAD = 40;

function Tree({ trace, layout, expanded, visible, current, selected, proof, proofOk, onSelect }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>();

  // Pan/zoom writes the transform straight to the DOM: no React re-render per frame.
  useEffect(() => {
    const svg = svgRef.current!;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.02, 4])
      .on("zoom", (ev) => {
        gRef.current!.setAttribute("transform", ev.transform.toString());
        svg.classList.toggle("lod-low", ev.transform.k < 0.45);
      });
    zoomRef.current = z;
    const sel = select(svg).call(z).on("dblclick.zoom", null);
    const { width: W, height: H } = svg.getBoundingClientRect();
    const k = Math.min((W - 2 * PAD) / layout.width, (H - 2 * PAD) / layout.height, 1.2);
    const top = layout.minY - CARD_H / 2;
    const t = zoomIdentity
      .translate((W - layout.width * k) / 2, (H - layout.height * k) / 2 - top * k)
      .scale(k);
    sel.call(z.transform, t);
    return () => {
      sel.on(".zoom", null);
    };
  }, [layout]);

  const { x, y } = layout;
  return (
    <svg ref={svgRef} className="tree">
      <g ref={gRef} className={proof.size ? `has-proof ${proofOk ? "" : "proof-bad"}` : ""}>
        <g className="edges">
          {trace.nodes.map((n) => {
            if (n.parent === null || !visible.has(n.id)) return null;
            const x0 = x[n.parent] + CARD_W, y0 = y[n.parent], x1 = x[n.id], y1 = y[n.id];
            return (
              <g key={n.id} className={proof.has(n.id) && proof.has(n.parent) ? "edge proof" : "edge"}>
                <path
                  d={`M${x0},${y0} C${x0 + 40},${y0} ${x1 - 80},${y1} ${x1 - 62},${y1} L${x1},${y1}`}
                  strokeWidth={0.6 + 4.5 * n.p}
                />
                <text x={x1 - 5} y={y1 - 4}>
                  {n.action} {pct(n.p)}
                </text>
              </g>
            );
          })}
        </g>
        <g className="nodes">
          {trace.nodes.map((n) => {
            if (!visible.has(n.id)) return null;
            const top = n.stack.at(-1);
            const cls = ["node", expanded.has(n.id) ? "expanded" : "frontier"];
            if (n.id === selected) cls.push("selected");
            if (proof.has(n.id)) cls.push("proof");
            if (n.id === current) cls.push("current");
            return (
              <g
                key={n.id}
                className={cls.join(" ")}
                transform={`translate(${x[n.id]},${y[n.id] - CARD_H / 2})`}
                onClick={() => onSelect(n.id)}
              >
                <title>{top ?? "empty stack"}</title>
                <rect className="card" width={CARD_W} height={CARD_H} rx={4} />
                <line className="sep" x1={20} x2={20} y1={0} y2={CARD_H} />
                <text className="depth" x={10} y={CARD_H / 2}>{n.stack.length}</text>
                <text className="formula" x={26} y={CARD_H / 2}>
                  {top === undefined ? "∅" : truncate(top, 22)}
                </text>
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

export default memo(Tree);
