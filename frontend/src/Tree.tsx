import { memo, useLayoutEffect, useRef } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { CARD_H, CARD_W, displayStack, pct, type Layout, type Trace } from "./trace";

type Props = {
  trace: Trace;
  layout: Layout; // laid out for the finished search, so nothing shifts while it plays
  visible: Set<number>;
  current: number | null;
  selected: number | null;
  proof: Set<number>;
  onSelect: (id: number) => void;
};

const PAD = 18;

/** Search tree. Fitted once to the finished search; the camera never moves on its own. */
function Tree({ trace, layout, visible, current, selected, proof, onSelect }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>();

  const fit = () => {
    const { width: W, height: H } = svgRef.current!.getBoundingClientRect();
    const y0 = layout.minY - CARD_H / 2;
    const k = Math.max(0.01, Math.min((W - 2 * PAD) / layout.width, (H - 2 * PAD) / layout.height, 1.6));
    return zoomIdentity.translate(W / 2 - (layout.width / 2) * k, H / 2 - (y0 + layout.height / 2) * k).scale(k);
  };

  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.001, 5])
      .on("zoom", (ev) => gRef.current!.setAttribute("transform", ev.transform.toString()));
    zoomRef.current = z;
    const sel = select(svg).call(z).on("dblclick.zoom", null);
    sel.call(z.transform, fit());
    const resize = new ResizeObserver(() => sel.call(z.transform, fit()));
    resize.observe(svg);
    return () => { resize.disconnect(); sel.on(".zoom", null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const { x, y } = layout;
  return (
    <>
      <svg ref={svgRef} className="tree" role="group" aria-label="Search tree">
        <g ref={gRef} className={proof.size ? "has-proof" : ""}>
          <g className="edges">
            {trace.nodes.map((n) => {
              if (n.parent === null || !visible.has(n.id)) return null;
              const x0 = x[n.parent] + CARD_W, y0 = y[n.parent], x1 = x[n.id], y1 = y[n.id];
              const mx = (x0 + x1) / 2;
              return (
                <g key={n.id} className={`edge ${proof.has(n.id) && proof.has(n.parent) ? "proof" : ""}`}>
                  <path d={`M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`} strokeWidth={0.75 + 2.5 * n.p} />
                  <text x={layout.narrow ? x1 + CARD_W / 2 : x1 - 5}
                    y={y1 - (layout.narrow ? 16 : 5)} textAnchor={layout.narrow ? "middle" : "end"}>{pct(n.p)}</text>
                </g>
              );
            })}
          </g>
          <g className="nodes">
            {trace.nodes.map((n) => {
              if (!visible.has(n.id)) return null;
              const cls = ["node", n.action ? `act-${n.action}` : "act-root"];
              if (n.id === selected) cls.push("selected");
              if (n.id === current) cls.push("current");
              if (proof.has(n.id)) cls.push("proof");
              return (
                <g key={n.id} className={cls.join(" ")} transform={`translate(${x[n.id]},${y[n.id] - CARD_H / 2})`}
                  role="button" tabIndex={0} aria-label={`${n.action ?? "Start"} · node ${n.id}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(n.id); }
                  }}
                  onClick={() => onSelect(n.id)}>
                  <title>{displayStack(n.stack).join("   |   ") || "empty stack"}</title>
                  <rect className="chip" width={CARD_W} height={CARD_H} rx={5} />
                  <text x={CARD_W / 2} y={CARD_H / 2}>{n.action ?? "start"}</text>
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <div className="zoom-controls">
        <button aria-label="Zoom out" onClick={() => select(svgRef.current!).call(zoomRef.current!.scaleBy, 0.75)}>−</button>
        <button aria-label="Fit tree" onClick={() => select(svgRef.current!).call(zoomRef.current!.transform, fit())}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" /></svg>
        </button>
        <button aria-label="Zoom in" onClick={() => select(svgRef.current!).call(zoomRef.current!.scaleBy, 1.33)}>+</button>
      </div>
    </>
  );
}

export default memo(Tree);
