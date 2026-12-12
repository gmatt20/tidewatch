"use client";

import { useEffect, useRef, useState } from "react";
import type { Briefing } from "@/lib/types";
import { ft, pacificDayShort, pacificTime } from "./format";

const HEIGHT = 300;
const PAD = { top: 28, right: 12, bottom: 32, left: 40 };
const DAY_MS = 24 * 60 * 60 * 1000;
/** Pacific midnight in December is 08:00 UTC. */
const PACIFIC_MIDNIGHT_UTC_MS = 8 * 60 * 60 * 1000;

const path = (pts: [number, number][]) =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");

/** Predicted tide, expected water (prediction + harbor offset) and reference lines. */
export function TideChart({ briefing }: { briefing: Briefing }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { tides, elevation, seawall, risk } = briefing;
  const expectedOffset = tides.offset.expectedFt;
  const worstOffset = tides.offset.worstCaseFt;
  const points = tides.series.map((p) => ({ ms: Date.parse(p.t), ft: p.predictedFt }));
  const t0 = points[0].ms;
  const t1 = points[points.length - 1].ms;

  const heights = [
    ...points.map((p) => p.ft),
    ...points.map((p) => p.ft + worstOffset),
    elevation.streetFt,
    ...(seawall.heightFt === null ? [] : [seawall.heightFt]),
  ];
  const yMin = Math.floor(Math.min(...heights));
  const yMax = Math.ceil(Math.max(...heights) + 0.5);

  const innerW = width - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (ms: number) => PAD.left + ((ms - t0) / (t1 - t0 || 1)) * innerW;
  const y = (f: number) => PAD.top + (1 - (f - yMin) / (yMax - yMin)) * innerH;

  const predicted = path(points.map((p) => [x(p.ms), y(p.ft)]));
  const expected = path(points.map((p) => [x(p.ms), y(p.ft + expectedOffset)]));
  const band =
    expected +
    [...points].reverse().map((p) => `L${x(p.ms).toFixed(1)},${y(p.ft + worstOffset).toFixed(1)}`).join("") +
    "Z";

  const yTicks: number[] = [];
  for (let f = Math.ceil(yMin / 2) * 2; f <= yMax; f += 2) yTicks.push(f);

  const midnights: number[] = [];
  for (
    let ms = Math.ceil((t0 - PACIFIC_MIDNIGHT_UTC_MS) / DAY_MS) * DAY_MS + PACIFIC_MIDNIGHT_UTC_MS;
    ms <= t1;
    ms += DAY_MS
  ) {
    midnights.push(ms);
  }
  const dayLabels = midnights.filter((ms) => ms + DAY_MS / 2 <= t1).map((ms) => ms + DAY_MS / 2);

  const streetY = y(elevation.streetFt);
  const wallY = seawall.heightFt === null ? null : y(seawall.heightFt);
  const peakX = x(Date.parse(risk.peak.t));
  const peakY = y(risk.peak.expectedFt);

  const summary =
    `Tide chart, Dec 22 to 26. The highest expected water is ${ft(risk.peak.expectedFt)} on ` +
    `${pacificTime(risk.peak.t)}. Your street is at ${ft(elevation.streetFt)}` +
    (seawall.heightFt === null ? "." : ` and the seawall is about ${ft(seawall.heightFt)}.`);

  return (
    <div>
      <div ref={box} className="w-full">
        <svg width={width} height={HEIGHT} role="img" aria-label={summary} className="block font-ui">
          {/* Grid */}
          {yTicks.map((f) => (
            <g key={f}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(f)} y2={y(f)} className="stroke-lavender" />
              <text x={PAD.left - 8} y={y(f)} dy="0.32em" textAnchor="end" className="fill-slate text-[11px]">
                {f}
              </text>
            </g>
          ))}
          {midnights.map((ms) => (
            <line key={ms} x1={x(ms)} x2={x(ms)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-lavender" />
          ))}
          {dayLabels.map((ms) => (
            <text
              key={ms}
              x={x(ms)}
              y={HEIGHT - PAD.bottom + 20}
              textAnchor="middle"
              className="fill-ink-secondary text-[11px]"
            >
              {width < 480 ? pacificDayShort(ms).split(" ")[1] : pacificDayShort(ms)}
            </text>
          ))}
          <text x={PAD.left - 8} y={PAD.top - 12} textAnchor="end" className="fill-slate text-[10px]">
            ft
          </text>

          {/* Water */}
          <path d={band} className="fill-primary/10" />
          <path d={predicted} fill="none" className="stroke-periwinkle" strokeWidth={1.5} />
          <path d={expected} fill="none" className="stroke-primary" strokeWidth={2} />

          {/* Reference lines */}
          {wallY !== null && (
            <g>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={wallY}
                y2={wallY}
                strokeDasharray="6 4"
                strokeWidth={1.5}
                className="stroke-ink-secondary"
              />
              <text x={width - PAD.right} y={wallY - 6} textAnchor="end" className="fill-ink-secondary text-[11px]">
                Seawall ~{ft(seawall.heightFt!)} (approx.)
              </text>
            </g>
          )}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={streetY}
            y2={streetY}
            strokeDasharray="2 4"
            strokeWidth={2}
            strokeLinecap="round"
            className="stroke-ink"
          />
          <text x={width - PAD.right} y={streetY + 15} textAnchor="end" className="fill-ink text-[11px]">
            Your street {ft(elevation.streetFt)}
          </text>

          {/* Peaks */}
          {tides.peaks.map((p) => (
            <circle
              key={p.t}
              cx={x(Date.parse(p.t))}
              cy={y(p.expectedFt)}
              r={3}
              className="fill-surface stroke-primary"
              strokeWidth={1.5}
            />
          ))}
          <circle cx={peakX} cy={peakY} r={5} className="fill-primary" />
          <text
            x={Math.min(Math.max(peakX, PAD.left + 40), width - PAD.right - 40)}
            y={peakY - 10}
            textAnchor="middle"
            className="fill-ink text-[11px]"
          >
            {ft(risk.peak.expectedFt)} expected
          </text>
        </svg>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 font-ui text-sm text-ink-secondary">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 rounded bg-primary" />
          Expected water (+{ft(expectedOffset)} recent harbor offset)
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 rounded bg-periwinkle" />
          NOAA prediction
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-5 rounded-xs bg-primary/10" />
          Up to worst case (+{ft(worstOffset)})
        </li>
      </ul>
    </div>
  );
}
