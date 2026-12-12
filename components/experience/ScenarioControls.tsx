"use client";

/**
 * Scenario pills, the "what if" extra-water slider, the wall slider and a live
 * readout of what they mean for the street this week.
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pacificDayShort } from "@/components/format";
import {
  CUSTOM_EXTRA_MAX_FT,
  SCENARIO_LABEL,
  extraFor,
  formatDuration,
  maxPredicted,
  minutesAbove,
  spansAbove,
  type Scenario,
} from "./model";
import { useExperience, useExperienceStore, type ExperienceState } from "./store";
import { HOT, momentLabel, ui } from "./Timeline";

const SCENARIOS: Scenario[] = ["predicted", "expected", "worst", "custom"];

const selScenario = (s: ExperienceState) => s.scenario;
const selCustom = (s: ExperienceState) => s.customExtraFt;
const selWall = (s: ExperienceState) => s.wallFt;

const signed = (f: number) => `${f < 0 ? "−" : "+"}${Math.abs(f).toFixed(1)} ft`;

type Mark = { value: number; label: string; hot?: boolean };

/** A hairline slider with a small square thumb. Pointer, touch and keyboard. */
function HairSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  valueText,
  display,
  marks = [],
  dim = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  valueText: string;
  display: string;
  marks?: Mark[];
  dim?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const pct = (v: number) => ((v - min) / (max - min)) * 100;

  const fromPointer = (clientX: number) => {
    const el = track.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    onChange(clamp(min + ((clientX - r.left) / r.width) * (max - min)));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    setDragging(true);
    fromPointer(e.clientX);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = step * 10;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? value + (e.shiftKey ? big : step)
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? value - (e.shiftKey ? big : step)
          : e.key === "PageUp"
            ? value + big
            : e.key === "PageDown"
              ? value - big
              : e.key === "Home"
                ? min
                : e.key === "End"
                  ? max
                  : null;
    if (next === null) return;
    e.preventDefault();
    onChange(clamp(next));
  };

  return (
    <div className={`transition-opacity duration-300 motion-reduce:transition-none ${dim ? "opacity-55 hover:opacity-100" : ""}`}>
      <div className="flex items-baseline justify-between gap-4">
        <span className={ui.label}>{label}</span>
        <span className="font-display text-xl font-extralight tabular-nums text-white">{display}</span>
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(2))}
        aria-valuetext={valueText}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => dragging && fromPointer(e.clientX)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={onKeyDown}
        className={`relative h-11 select-none outline-offset-2 focus-visible:outline-1 focus-visible:outline-white ${
          dragging ? "cursor-grabbing" : "cursor-pointer"
        }`}
        style={{ touchAction: "pan-y" }}
      >
        <div ref={track} className="absolute inset-x-1.5 top-1/2">
          <div className="absolute inset-x-0 h-px bg-white/30" />
          <div className="absolute left-0 h-px bg-white" style={{ width: `${pct(value)}%` }} />
          {marks
            .filter((m) => m.value >= min && m.value <= max)
            .map((m) => (
              <span
                key={m.label}
                title={m.label}
                aria-hidden="true"
                className="absolute -top-2 h-4 w-px"
                style={{ left: `${pct(m.value)}%`, backgroundColor: m.hot ? HOT : "rgba(255,255,255,0.6)" }}
              />
            ))}
          <span
            aria-hidden="true"
            className={`absolute -top-1.5 size-3 -translate-x-1/2 border border-white transition-colors ${
              dragging ? "bg-black" : "bg-white"
            }`}
            style={{ left: `${pct(value)}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function ScenarioControls({ className = "" }: { className?: string }) {
  const store = useExperienceStore();
  const { briefing } = store;
  const { offset } = briefing.tides;
  const streetFt = briefing.elevation.streetFt;
  const realWallFt = briefing.seawall.heightFt;

  const labelId = useId();
  const scenario = useExperience(selScenario);
  const customExtraFt = useExperience(selCustom);
  const wallFt = useExperience(selWall);
  const extra = extraFor(scenario, offset, customExtraFt);

  const points = store.points;
  const maxPred = useMemo(() => maxPredicted(points), [points]);
  const peakFt = maxPred + extra;

  const streetMin = useMemo(() => minutesAbove([...points], streetFt, extra), [points, streetFt, extra]);
  const wallMin = useMemo(
    () => (wallFt === null ? null : minutesAbove([...points], wallFt, extra)),
    [points, wallFt, extra],
  );
  const spans = useMemo(() => spansAbove(points, streetFt, extra), [points, streetFt, extra]);
  const byDay = useMemo(() => {
    const out: { day: string; minutes: number; midMs: number }[] = [];
    for (const s of spans) {
      const day = pacificDayShort(s.startMs);
      const minutes = (s.endMs - s.startMs) / 60_000;
      const prev = out.find((d) => d.day === day);
      if (prev) prev.minutes += minutes;
      else out.push({ day, minutes, midMs: (s.startMs + s.endMs) / 2 });
    }
    return out;
  }, [spans]);

  const streetAt = streetFt - maxPred; // extra water needed to reach the street
  const wallAt = wallFt === null ? null : wallFt - maxPred;

  return (
    <section aria-label="What-if controls" className={`text-white ${className}`}>
      {/* Scenarios */}
      <p className={ui.label} id={labelId}>
        Extra water on top of the tide
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="mt-3 grid grid-cols-2 border border-white/40 sm:grid-cols-4"
      >
        {SCENARIOS.map((s, i) => {
          const on = scenario === s;
          const e = extraFor(s, offset, customExtraFt);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => store.set({ scenario: s })}
              className={`flex min-h-14 flex-col items-start justify-center gap-1.5 px-3 py-2 text-left transition-colors ${
                on ? "bg-white text-black" : "bg-transparent text-white hover:bg-white/10"
              } ${i % 2 ? "border-l border-white/40" : ""} ${i > 1 ? "border-t border-white/40 sm:border-t-0" : ""} ${
                i === 2 ? "sm:border-l" : ""
              }`}
            >
              <span className="font-display text-[10px] uppercase tracking-[0.14em]">{SCENARIO_LABEL[s]}</span>
              <span className={`font-sans text-sm font-light tabular-nums ${on ? "text-black/70" : "text-[#cfcfcf]"}`}>
                {signed(e)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 font-sans text-xs font-light text-[#cfcfcf]">
        Expected adds the harbor&apos;s recent average above predictions. Worst case is the city&apos;s 22-inch scenario.
      </p>

      {/* What if */}
      <div className="mt-8">
        <HairSlider
          label="What if the sea ran higher"
          value={customExtraFt}
          min={0}
          max={CUSTOM_EXTRA_MAX_FT}
          step={0.05}
          onChange={(v) => store.set({ customExtraFt: v, scenario: "custom" })}
          display={signed(customExtraFt)}
          valueText={`${signed(customExtraFt)} above the NOAA prediction`}
          dim={scenario !== "custom"}
          marks={[
            { value: offset.expectedFt, label: `Expected ${signed(offset.expectedFt)}` },
            { value: offset.worstCaseFt, label: `Worst case ${signed(offset.worstCaseFt)}` },
            { value: streetAt, label: `Reaches your street at ${signed(streetAt)}`, hot: true },
            ...(wallAt === null ? [] : [{ value: wallAt, label: `Tops the wall at ${signed(wallAt)}`, hot: true }]),
          ]}
        />
        <p className="mt-1 font-sans text-xs font-light text-[#cfcfcf]">
          {streetAt <= 0
            ? "The plain NOAA prediction already reaches your street's height."
            : `Water reaches your street's height at ${signed(streetAt)}.`}
          {wallAt !== null && wallAt > 0 && ` It tops the wall at ${signed(wallAt)}.`}
          {" "}Red ticks mark those points.
        </p>
      </div>

      {/* Wall */}
      <div className="mt-8">
        {realWallFt === null || wallFt === null ? (
          <div className="border-t border-white/20 pt-4">
            <p className={ui.label}>Raise the wall</p>
            <p className="mt-2 font-sans text-sm font-light text-[#cfcfcf]">
              We couldn&apos;t find a seawall height with a confirmed datum for your block, so the wall is left out.
            </p>
          </div>
        ) : (
          <>
            <HairSlider
              label="Raise the wall"
              value={wallFt}
              min={Math.floor((streetFt - 1) * 10) / 10}
              max={Math.ceil((streetFt + 6) * 10) / 10}
              step={0.1}
              onChange={(v) => store.set({ wallFt: v })}
              display={`${wallFt.toFixed(1)} ft`}
              valueText={`Wall top ${wallFt.toFixed(1)} ft, ${(wallFt - streetFt).toFixed(1)} ft above your street`}
              marks={[
                { value: streetFt, label: `Your street ${streetFt.toFixed(1)} ft` },
                { value: realWallFt, label: `Today's wall ~${realWallFt.toFixed(1)} ft` },
                { value: peakFt, label: `Peak water ${peakFt.toFixed(1)} ft`, hot: true },
              ]}
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <p className="font-sans text-xs font-light text-[#cfcfcf]">
                Peak water this week: {peakFt.toFixed(1)} ft (red tick). Today&apos;s wall is about{" "}
                {realWallFt.toFixed(1)} ft (approximate).
              </p>
              <button
                type="button"
                onClick={() => store.set({ wallFt: realWallFt })}
                disabled={Math.abs(wallFt - realWallFt) < 0.001}
                className={ui.ghost}
              >
                Reset to ~{realWallFt.toFixed(1)} ft
              </button>
            </div>
          </>
        )}
      </div>

      {/* Impact */}
      <div aria-live="polite" className="mt-10 border-t border-white/20 pt-6">
        <p className={ui.label}>This week, in this scenario</p>
        <p className="mt-3 font-display text-xl leading-snug font-extralight sm:text-2xl">
          {streetMin > 0 ? (
            <>
              Water would be above your street&apos;s height for about{" "}
              <span style={{ color: HOT }} className="tabular-nums">
                {formatDuration(streetMin)}
              </span>
              {spans.length > 1 ? `, across ${spans.length} high tides.` : "."}
            </>
          ) : (
            <>
              Water stays below your street all week, with{" "}
              <span className="tabular-nums">{(streetFt - peakFt).toFixed(1)} ft</span> to spare at the highest tide.
            </>
          )}
        </p>
        {wallMin !== null && wallFt !== null && (
          <p className="mt-3 font-sans text-base font-light text-[#f5f5f7]">
            {wallMin > 0 ? (
              <>
                It would top the wall for about{" "}
                <span style={{ color: HOT }} className="tabular-nums">
                  {formatDuration(wallMin)}
                </span>
                , so water could pour onto the street.
              </>
            ) : streetMin > 0 ? (
              <>
                The wall would hold it back with {(wallFt - peakFt).toFixed(1)} ft to spare, but storm drains can
                still back up.
              </>
            ) : (
              <>The wall stays {(wallFt - peakFt).toFixed(1)} ft above the highest water.</>
            )}
          </p>
        )}
        {byDay.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Time above your street by day">
            {byDay.map((d) => (
              <li key={d.day}>
                <button
                  type="button"
                  onClick={() => store.set({ tMs: d.midMs, playing: false })}
                  aria-label={`${d.day}: ${formatDuration(d.minutes)} above your street. Go to ${momentLabel(d.midMs)}`}
                  className="flex h-11 items-center gap-2 border border-white/30 px-3 font-display text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:border-white hover:bg-white/10"
                >
                  {d.day}
                  <span className="font-sans text-xs font-light tracking-normal normal-case tabular-nums" style={{ color: HOT }}>
                    {formatDuration(d.minutes)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
