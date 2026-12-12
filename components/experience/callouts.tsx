"use client";

/**
 * Hairline callouts for 3D scenes, drawn as plain DOM over the canvas.
 *
 * drei's <Html> mounts a React root per label, which React Strict Mode tears
 * down mid-render in development. Instead, the labels render once as normal
 * DOM (`CalloutLayer`, outside the <Canvas>), and `CalloutProjector` (inside
 * it) moves them every frame. Side labels sit in the left or right gutter and
 * are pushed apart so they never overlap; leader lines join them to their point.
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode, type RefObject } from "react";
import * as THREE from "three";

export type CalloutSide = "left" | "right" | "above";

export type Callout = { id: string; content: ReactNode; tone?: "default" | "hot" | "muted" };

export type CalloutAnchor = {
  id: string;
  side: CalloutSide;
  /** Writes the world position into `out`. Return false to hide the callout. */
  locate: (out: THREE.Vector3) => boolean;
};

type Elements = { box: HTMLDivElement | null; line: SVGLineElement | null; dot: SVGCircleElement | null };
export type CalloutRegistry = Map<string, Elements>;

const GUTTER = 16;
const GAP = 8;
const LEAD = 14;

const TONE = {
  default: "border-mist/90 text-mist",
  hot: "border-flood text-flood",
  muted: "border-mist/30 text-ash",
};

export function useCalloutRegistry() {
  return useRef<CalloutRegistry>(new Map());
}

const entry = (registry: RefObject<CalloutRegistry>, id: string): Elements => {
  let e = registry.current.get(id);
  if (!e) {
    e = { box: null, line: null, dot: null };
    registry.current.set(id, e);
  }
  return e;
};

/** The DOM half. Place it as a sibling of the <Canvas>, inside a relative parent. */
export function CalloutLayer({ callouts, registry }: { callouts: Callout[]; registry: RefObject<CalloutRegistry> }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute inset-0 h-full w-full">
        {callouts.map((c) => (
          <g key={c.id} className={c.tone === "hot" ? "text-flood" : c.tone === "muted" ? "text-mist/30" : "text-mist/70"}>
            <line
              ref={(el) => {
                entry(registry, c.id).line = el;
              }}
              stroke="currentColor"
              strokeWidth={1}
              visibility="hidden"
            />
            <circle
              ref={(el) => {
                entry(registry, c.id).dot = el;
              }}
              r={2.5}
              fill="currentColor"
              visibility="hidden"
            />
          </g>
        ))}
      </svg>
      {callouts.map((c) => (
        <div
          key={c.id}
          ref={(el) => {
            entry(registry, c.id).box = el;
          }}
          style={{ visibility: "hidden" }}
          className={`absolute top-0 left-0 border bg-void/70 px-2.5 py-1.5 font-display text-[10px] leading-snug tracking-[0.15em] whitespace-nowrap uppercase will-change-transform sm:text-[11px] ${
            TONE[c.tone ?? "default"]
          }`}
        >
          {c.content}
        </div>
      ))}
    </div>
  );
}

type Placed = { anchor: CalloutAnchor; els: Elements; px: number; py: number; w: number; h: number; x: number; y: number };

const hide = (els: Elements) => {
  if (els.box) els.box.style.visibility = "hidden";
  els.line?.setAttribute("visibility", "hidden");
  els.dot?.setAttribute("visibility", "hidden");
};

/** Stacks one gutter's labels near their points without overlapping or leaving the canvas. */
function stack(group: Placed[], height: number) {
  group.sort((a, b) => a.py - b.py);
  let top = GAP;
  for (const p of group) {
    p.y = Math.max(p.py - p.h / 2, top);
    top = p.y + p.h + GAP;
  }
  let bottom = height - GAP;
  for (let i = group.length - 1; i >= 0; i--) {
    const p = group[i];
    if (p.y + p.h > bottom) p.y = bottom - p.h;
    bottom = p.y - GAP;
  }
}

/** The 3D half. Place it inside the <Canvas>. */
export function CalloutProjector({
  anchors,
  registry,
}: {
  anchors: CalloutAnchor[];
  registry: RefObject<CalloutRegistry>;
}) {
  const v = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const { width, height } = state.size;
    const placed: Placed[] = [];

    for (const anchor of anchors) {
      const els = registry.current.get(anchor.id);
      if (!els?.box) continue;
      if (!anchor.locate(v)) {
        hide(els);
        continue;
      }
      v.project(state.camera);
      if (v.z > 1) {
        hide(els);
        continue;
      }
      placed.push({
        anchor,
        els,
        px: ((v.x + 1) / 2) * width,
        py: ((1 - v.y) / 2) * height,
        w: els.box.offsetWidth,
        h: els.box.offsetHeight,
        x: 0,
        y: 0,
      });
    }

    const left = placed.filter((p) => p.anchor.side === "left");
    const right = placed.filter((p) => p.anchor.side === "right");
    stack(left, height);
    stack(right, height);
    left.forEach((p) => (p.x = GUTTER));
    right.forEach((p) => (p.x = width - GUTTER - p.w));
    placed
      .filter((p) => p.anchor.side === "above")
      .forEach((p) => {
        p.x = Math.min(Math.max(p.px - p.w / 2, GUTTER), width - GUTTER - p.w);
        p.y = p.py - p.h - LEAD;
      });

    for (const p of placed) {
      const { box, line, dot } = p.els;
      if (!box) continue;
      box.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      box.style.visibility = "visible";
      const [lx, ly] =
        p.anchor.side === "left"
          ? [p.x + p.w, p.y + p.h / 2]
          : p.anchor.side === "right"
            ? [p.x, p.y + p.h / 2]
            : [p.px, p.y + p.h];
      line?.setAttribute("x1", lx.toFixed(1));
      line?.setAttribute("y1", ly.toFixed(1));
      line?.setAttribute("x2", p.px.toFixed(1));
      line?.setAttribute("y2", p.py.toFixed(1));
      line?.setAttribute("visibility", "visible");
      dot?.setAttribute("cx", p.px.toFixed(1));
      dot?.setAttribute("cy", p.py.toFixed(1));
      dot?.setAttribute("visibility", "visible");
    }
  });

  return null;
}
