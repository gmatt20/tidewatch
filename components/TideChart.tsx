"use client";

/**
 * The week's water for the current scenario, with the NOAA prediction as a faint
 * line. Hover to read any moment; click or drag to move the shared cursor.
 * Must be rendered inside <ExperienceProvider>.
 */
import { useMemo, useState, type PointerEvent } from "react";
import type { Briefing } from "@/lib/types";
import {
  HOT,
  INK,
  WATER,
  isoOf,
  pacificMidnights,
  pathOf,
  statusTone,
  ui,
  useElementWidth,
  useSvgId,
  useTweened,
} from "./experience/Timeline";
import { SCENARIO_LABEL, maxPredicted, predictedAt, sampleSeries, waterStatus, type TidePoint } from "./experience/model";
import { useExperience, useExperienceStore, type ExperienceState } from "./experience/store";
import { ft, pacificDayShort, pacificTime } from "./format";

const HEIGHT = 300;
const PAD = { top: 28, right: 12, bottom: 32, left: 36 };
const DAY_MS = 24 * 60 * 60 * 1000;

const selT = (s: ExperienceState) => s.tMs;
const selWall = (s: ExperienceState) => s.wallFt;
const selScenario = (s: ExperienceState) => s.scenario;
const selExtra = (s: ExperienceState, store: ReturnType<typeof useExperienceStore>) => store.extraFt(s);

/**
 * `briefing` is optional and only kept for compatibility: the chart reads the
 * briefing from the surrounding ExperienceProvider.
 */
export function TideChart(props: { briefing?: Briefing }) {
  const store = useExperienceStore();
  const briefing = props.briefing ?? store.briefing;
  const { startMs: t0, endMs: t1 } = store;
  const points = store.points as TidePoint[];
  const { tides, elevation, seawall } = briefing;
  const streetFt = elevation.streetFt;

  const tMs = useExperience(selT);
  const wallFt = useExperience(selWall);
  const scenario = useExperience(selScenario);
  const extra = useExperience(selExtra);
  const shownExtra = useTweened(extra);

  const [box, width] = useElementWidth<HTMLDivElement>();
  const gradFill = useSvgId();
  const gradLine = useSvgId();
  const clipStreet = useSvgId();
  const clipWall = useSvgId();

  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const maxPred = useMemo(() => maxPredicted(points), [points]);
  const minPred = useMemo(() => Math.min(...points.map((p) => p.ft)), [points]);
  const scaleExtra = Math.max(tides.offset.worstCaseFt, shownExtra);
  const yMin = Math.floor(minPred);
  const yMax = Math.ceil(Math.max(maxPred + scaleExtra, streetFt, wallFt ?? -Infinity) + 0.5);

  const innerW = width - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (ms: number) => PAD.left + ((ms - t0) / (t1 - t0 || 1)) * innerW;
  const y = (f: number) => PAD.top + (1 - (f - yMin) / (yMax - yMin)) * innerH;
  const base = HEIGHT - PAD.bottom;

  const samples = useMemo(() => sampleSeries(points, Math.min(800, Math.max(240, innerW / 1.5))), [points, innerW]);
  const midnights = useMemo(() => pacificMidnights(t0, t1), [t0, t1]);

  const line = pathOf(samples.map((p): [number, number] => [x(p.ms), y(p.ft + shownExtra)]));
  const fill = `${line}L${x(t1)},${base}L${x(t0)},${base}Z`;
  const predicted = pathOf(samples.map((p) => [x(p.ms), y(p.ft)]));

  const yTicks: number[] = [];
  for (let f = Math.ceil(yMin / 2) * 2; f <= yMax; f += 2) yTicks.push(f);
  const dayLabels = midnights.filter((ms) => ms + DAY_MS / 2 <= t1).map((ms) => ms + DAY_MS / 2);

  const streetY = y(streetFt);
  const wallY = wallFt === null ? null : y(wallFt);
  const wallIsReal = wallFt !== null && seawall.heightFt !== null && Math.abs(wallFt - seawall.heightFt) < 0.001;

  const cursorX = x(tMs);
  const cursorY = y(predictedAt(points, tMs) + shownExtra);

  // Pointer → time
  const msAt = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    const k = (clientX - r.left - PAD.left) / innerW;
    return t0 + Math.min(1, Math.max(0, k)) * (t1 - t0);
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const ms = msAt(e.currentTarget, e.clientX);
    setHoverMs(ms);
    store.set({ tMs: ms, playing: false });
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const ms = msAt(e.currentTarget, e.clientX);
    if (dragging) store.set({ tMs: ms });
    if (dragging || e.pointerType === "mouse") setHoverMs(ms);
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    setDragging(false);
    if (e.pointerType !== "mouse") setHoverMs(null);
  };

  const tip = hoverMs === null ? null : waterStatus(predictedAt(points, hoverMs) + extra, streetFt, wallFt);
  const tipX = hoverMs === null ? 0 : x(hoverMs);

  const peak = briefing.risk.peak;
  const summary =
    `Tide chart, Dec 22 to 26, ${SCENARIO_LABEL[scenario]} scenario. The highest water is about ` +
    `${ft(peak.predictedFt + extra)} on ${pacificTime(peak.t)}. Your street is at ${ft(streetFt)}` +
    (wallFt === null ? "." : ` and the wall is ${wallIsReal ? "about " : "set to "}${ft(wallFt)}.`);

  return (
    <div className="text-white">
      <div
        ref={box}
        className={`relative w-full select-none ${dragging ? "cursor-grabbing" : "cursor-crosshair"}`}
        style={{ touchAction: "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={(e) => !dragging && e.pointerType === "mouse" && setHoverMs(null)}
      >
        <svg width={width} height={HEIGHT} role="img" aria-label={summary} className="block font-display">
          <defs>
            <linearGradient id={gradFill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={WATER.light} stopOpacity="0.4" />
              <stop offset="60%" stopColor={WATER.deep} stopOpacity="0.14" />
              <stop offset="100%" stopColor={WATER.deep} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={gradLine} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={WATER.light} />
              <stop offset="100%" stopColor={WATER.deep} />
            </linearGradient>
            <clipPath id={clipStreet}>
              <rect x={0} y={0} width={width} height={Math.max(0, streetY)} />
            </clipPath>
            {wallY !== null && (
              <clipPath id={clipWall}>
                <rect x={0} y={0} width={width} height={Math.max(0, wallY)} />
              </clipPath>
            )}
          </defs>

          {/* Grid */}
          {yTicks.map((f) => (
            <g key={f}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(f)} y2={y(f)} stroke={INK.white} strokeOpacity={0.08} />
              <text x={PAD.left - 8} y={y(f)} dy="0.32em" textAnchor="end" fill={INK.mid} className="text-[9px]">
                {f}
              </text>
            </g>
          ))}
          {midnights.map((ms) => (
            <line key={ms} x1={x(ms)} x2={x(ms)} y1={PAD.top} y2={base} stroke={INK.white} strokeOpacity={0.12} />
          ))}
          {dayLabels.map((ms) => (
            <text
              key={ms}
              x={x(ms)}
              y={base + 20}
              textAnchor="middle"
              fill={INK.mid}
              className="text-[9px] uppercase tracking-[0.16em]"
            >
              {width < 480 ? pacificDayShort(ms).split(" ")[1] : pacificDayShort(ms)}
            </text>
          ))}
          <text x={PAD.left - 8} y={PAD.top - 12} textAnchor="end" fill={INK.mid} className="text-[9px] uppercase tracking-[0.16em]">
            ft
          </text>

          {/* Water */}
          <path d={fill} fill={`url(#${gradFill})`} />
          <path d={fill} clipPath={`url(#${clipStreet})`} fill={HOT} opacity={0.3} />
          {wallY !== null && <path d={fill} clipPath={`url(#${clipWall})`} fill={HOT} opacity={0.55} />}
          {shownExtra > 0.01 && (
            <path d={predicted} fill="none" stroke={INK.white} strokeOpacity={0.35} strokeDasharray="1 3" />
          )}
          <path d={line} fill="none" stroke={`url(#${gradLine})`} strokeWidth={1.5} />

          {/* Reference lines */}
          {wallY !== null && wallFt !== null && (
            <g>
              <line x1={PAD.left} x2={width - PAD.right} y1={wallY} y2={wallY} stroke={INK.white} strokeOpacity={0.55} />
              <text x={width - PAD.right} y={wallY - 6} textAnchor="end" fill={INK.mid} className="text-[9px] uppercase tracking-[0.16em]">
                {wallIsReal ? `Seawall ~${ft(wallFt)} (approx.)` : `What-if wall ${ft(wallFt)}`}
              </text>
            </g>
          )}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={streetY}
            y2={streetY}
            stroke={INK.white}
            strokeDasharray="2 3"
          />
          <text x={width - PAD.right} y={streetY + 14} textAnchor="end" fill={INK.white} className="text-[9px] uppercase tracking-[0.16em]">
            Your street {ft(streetFt)}
          </text>

          {/* Daily peaks */}
          {tides.peaks.map((p) => (
            <rect
              key={p.t}
              x={x(Date.parse(p.t)) - 2.5}
              y={y(p.predictedFt + shownExtra) - 2.5}
              width={5}
              height={5}
              fill={INK.void}
              stroke={INK.white}
            />
          ))}

          {/* Shared cursor */}
          <line x1={cursorX} x2={cursorX} y1={PAD.top} y2={base} stroke={INK.white} />
          <rect x={cursorX - 4} y={cursorY - 4} width={8} height={8} fill={INK.white} />

          {/* Hover guide */}
          {hoverMs !== null && !dragging && (
            <line x1={tipX} x2={tipX} y1={PAD.top} y2={base} stroke={INK.white} strokeOpacity={0.4} strokeDasharray="2 2" />
          )}
        </svg>

        {tip && hoverMs !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 w-44 border border-white/40 bg-black px-3 py-2"
            style={{ left: Math.min(Math.max(0, tipX - 88), Math.max(0, width - 176)) }}
          >
            <p className={ui.label}>{pacificTime(isoOf(hoverMs))}</p>
            <p className="mt-1.5 font-display text-lg font-extralight tabular-nums">{ft(tip.levelFt)}</p>
            <p
              className="mt-1 font-display text-[9px] uppercase tracking-[0.14em]"
              style={{ color: statusTone(tip.state) }}
            >
              {tip.label}
            </p>
          </div>
        )}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 font-display text-[9px] uppercase tracking-[0.16em] text-[#cfcfcf]">
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-px w-5"
            style={{ background: `linear-gradient(90deg, ${WATER.light}, ${WATER.deep})` }}
          />
          {SCENARIO_LABEL[scenario]} ({extra >= 0 ? "+" : "−"}
          {ft(Math.abs(extra))})
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0 w-5 border-t border-dotted border-white/60" />
          NOAA prediction
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2 w-5 bg-[#ff4d4d]/50" />
          Above your street
        </li>
      </ul>
      <p className="mt-2 font-sans text-xs font-light text-[#cfcfcf]">Hover to read the water. Click or drag to move through the week.</p>
    </div>
  );
}
