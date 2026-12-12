"use client";

/**
 * The hero control: a scrubber over Dec 22–26 drawn as the week's tide, with
 * playback, speed, "jump to peak" and a live readout of the water at the cursor.
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  pacificClock,
  pacificDayShort,
  pacificTime,
} from "@/components/format";
import {
  CUSTOM_EXTRA_MAX_FT,
  maxPredicted,
  predictedAt,
  sampleSeries,
  spansAbove,
  sunElevationDeg,
  waterStatus,
  type Span,
  type TidePoint,
  type WaterStatus,
} from "./model";
import {
  useExperience,
  useExperienceStore,
  type ExperienceState,
} from "./store";

// ─── Shared helpers (also used by ScenarioControls, NerdPanel and TideChart) ───

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Pacific midnight in December is 08:00 UTC. */
const PACIFIC_MIDNIGHT_UTC_MS = 8 * HOUR_MS;

export const isoOf = (ms: number) => new Date(ms).toISOString();

/** Pacific midnights within [t0, t1]. */
export function pacificMidnights(t0: number, t1: number): number[] {
  const out: number[] = [];
  for (
    let ms =
      Math.ceil((t0 - PACIFIC_MIDNIGHT_UTC_MS) / DAY_MS) * DAY_MS +
      PACIFIC_MIDNIGHT_UTC_MS;
    ms <= t1;
    ms += DAY_MS
  ) {
    out.push(ms);
  }
  return out;
}

/** "Thu Dec 24, 8:26 AM". */
export const momentLabel = (ms: number) =>
  pacificTime(isoOf(ms)).replace(",", "");

/** Palette for the void-gallery look. Water is the only color; red only for water past the street or wall. */
export const INK = {
  white: "#ffffff",
  soft: "#f5f5f7",
  mid: "#cfcfcf",
  deep: "#111111",
  void: "#000000",
} as const;
export const WATER = { light: "#7dd3fc", deep: "#818cf8" } as const;
export const HOT = "#ff4d4d";

/** Status color for readouts: white while the street is dry, hot red once water is past it. */
export function statusTone(state: WaterStatus["state"]): string {
  return state === "below-street" ? INK.white : HOT;
}

/** Shared class strings for the skeletal frame. */
export const ui = {
  label: "font-display text-[10px] uppercase tracking-[0.19em] text-[#cfcfcf]",
  ghost:
    "inline-flex h-11 items-center justify-center gap-2 rounded-none border border-white/60 bg-transparent px-5 font-display text-[11px] uppercase tracking-[0.16em] text-white transition-colors hover:border-white hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent",
  segment: (on: boolean) =>
    `h-11 min-w-11 rounded-none px-3 font-display text-[11px] uppercase tracking-[0.14em] tabular-nums transition-colors ${
      on ? "bg-white text-black" : "bg-transparent text-white hover:bg-white/10"
    }`,
} as const;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(REDUCED_MOTION);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

/** Eases a number toward `target` so water rises and falls instead of jumping. */
export function useTweened(target: number, durationMs = 380): number {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const start = performance.now();
    const dur = reduced ? 0 : durationMs;
    let raf = 0;
    const step = (now: number) => {
      const k = dur ? Math.min(1, (now - start) / dur) : 1;
      const v = from + (target - from) * (1 - Math.pow(1 - k, 3));
      current.current = v;
      setValue(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduced]);

  return value;
}

/** Width of an element, kept up to date. */
export function useElementWidth<T extends HTMLElement>(initial = 720) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, Math.round(entry.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A safe id for SVG `url(#…)` references. */
export const useSvgId = () => useId().replace(/[^a-zA-Z0-9_-]/g, "");

/** Spans of daylight (sun above the horizon) between t0 and t1. */
export function daylightSpans(
  t0: number,
  t1: number,
  lat: number,
  lon: number,
): Span[] {
  const step = 10 * 60_000;
  const spans: Span[] = [];
  let open: Span | null = null;
  for (let ms = t0; ms <= t1; ms += step) {
    if (sunElevationDeg(ms, lat, lon) > -0.833) {
      if (open) open.endMs = Math.min(t1, ms + step);
      else spans.push((open = { startMs: ms, endMs: Math.min(t1, ms + step) }));
    } else {
      open = null;
    }
  }
  return spans;
}

export const pathOf = (pts: [number, number][]) =>
  pts
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join("");

// ─── Timeline ───

const SPEEDS = [1, 3, 12] as const;
const HEIGHT = 148;
const PAD = { top: 16, bottom: 28 };

const selT = (s: ExperienceState) => s.tMs;
const selPlaying = (s: ExperienceState) => s.playing;
const selSpeed = (s: ExperienceState) => s.hoursPerSecond;
const selWall = (s: ExperienceState) => s.wallFt;
const selExtra = (
  s: ExperienceState,
  store: ReturnType<typeof useExperienceStore>,
) => store.extraFt(s);

/** `compact` shrinks the readout and drops the legend and help text, for the hero dock. */
export function Timeline({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const store = useExperienceStore();
  const { briefing, startMs, endMs, peakMs } = store;
  const points = store.points as TidePoint[];
  const streetFt = briefing.elevation.streetFt;

  const tMs = useExperience(selT);
  const playing = useExperience(selPlaying);
  const speed = useExperience(selSpeed);
  const wallFt = useExperience(selWall);
  const extra = useExperience(selExtra);
  const shownExtra = useTweened(extra);

  const [box, width] = useElementWidth<HTMLDivElement>();
  const clipStreet = useSvgId();
  const clipWall = useSvgId();
  const gradWater = useSvgId();
  const gradLine = useSvgId();
  const glow = useSvgId();

  const levelFt = predictedAt(points, tMs) + extra;
  const status = waterStatus(levelFt, streetFt, wallFt);
  const tone = statusTone(status.state);
  const iso = isoOf(tMs);
  const clock = pacificClock(iso);
  const full = pacificTime(iso);
  const day = full.slice(0, full.lastIndexOf(","));

  // Fixed scale so the water visibly climbs as the what-if grows.
  const maxPred = useMemo(() => maxPredicted(points), [points]);
  const minPred = useMemo(() => Math.min(...points.map((p) => p.ft)), [points]);
  const yMin = minPred - 0.6;
  const yMax = Math.max(maxPred + CUSTOM_EXTRA_MAX_FT, streetFt + 6) + 0.3;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (ms: number) => ((ms - startMs) / (endMs - startMs)) * width;
  const y = (f: number) => PAD.top + (1 - (f - yMin) / (yMax - yMin)) * innerH;
  const base = HEIGHT - PAD.bottom;

  const samples = useMemo(
    () => sampleSeries(points, Math.min(600, Math.max(200, width / 2))),
    [points, width],
  );
  const days = useMemo(
    () => pacificMidnights(startMs, endMs),
    [startMs, endMs],
  );
  const daylight = useMemo(
    () =>
      daylightSpans(
        startMs,
        endMs,
        briefing.location.lat,
        briefing.location.lon,
      ),
    [startMs, endMs, briefing.location.lat, briefing.location.lon],
  );
  const flooded = useMemo(
    () => spansAbove(points, streetFt, extra),
    [points, streetFt, extra],
  );

  const line = pathOf(
    samples.map((p): [number, number] => [x(p.ms), y(p.ft + shownExtra)]),
  );
  const water = `${line}L${width},${base}L0,${base}Z`;
  const predictedLine = pathOf(samples.map((p) => [x(p.ms), y(p.ft)]));
  const headX = x(tMs);
  const headY = y(predictedAt(points, tMs) + shownExtra);
  const streetY = y(streetFt);
  const wallY = wallFt === null ? null : y(wallFt);

  // ── Scrubbing ──
  const resumeAfterDrag = useRef(false);
  const [dragging, setDragging] = useState(false);
  const scrubTo = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    store.set({ tMs: startMs + k * (endMs - startMs) });
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    resumeAfterDrag.current = store.getState().playing;
    store.set({ playing: false });
    setDragging(true);
    scrubTo(e.currentTarget, e.clientX);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) scrubTo(e.currentTarget, e.clientX);
  };
  const endDrag = () => {
    if (!dragging) return;
    setDragging(false);
    if (resumeAfterDrag.current) store.set({ playing: true });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = 6 * HOUR_MS;
    const step = e.shiftKey ? big : 30 * 60_000;
    const now = store.getState().tMs;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? now + step
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? now - step
          : e.key === "PageUp"
            ? now + big
            : e.key === "PageDown"
              ? now - big
              : e.key === "Home"
                ? startMs
                : e.key === "End"
                  ? endMs
                  : null;
    if (next === null) return;
    e.preventDefault();
    store.set({ tMs: next, playing: false });
  };

  const hoursIn = Math.round((tMs - startMs) / HOUR_MS);
  const valueText = `${momentLabel(tMs)}, water ${levelFt.toFixed(1)} ft, ${status.label}`;

  return (
    <section aria-label="Tide timeline" className={`text-white ${className}`}>
      {/* Live readout: a title card */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div className="min-w-0">
          <p className={ui.label}>{day}</p>
          <p
            className={`mt-2 ${compact ? "text-[28px] sm:text-[40px]" : "text-[44px] sm:text-[64px]"} font-display leading-none font-extralight tabular-nums`}
          >
            {clock}
          </p>
        </div>
        <div className="text-right sm:text-left">
          <p className={ui.label}>Water · NAVD88</p>
          <p
            className={`mt-2 ${compact ? "text-[28px] sm:text-[40px]" : "text-[44px] sm:text-[64px]"} font-display leading-none font-extralight tabular-nums`}
          >
            {levelFt.toFixed(1)}
            <span className="ml-1.5 text-base font-light tracking-[0.12em] text-[#cfcfcf]">
              FT
            </span>
          </p>
        </div>
        <p
          className="col-span-2 flex items-center gap-3 border-t border-white/20 pt-4 font-display text-xs uppercase tracking-[0.16em] transition-colors duration-500 motion-reduce:transition-none sm:col-span-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6 sm:pb-2"
          style={{ color: tone }}
        >
          <span
            aria-hidden="true"
            className="size-2 shrink-0 transition-colors duration-500 motion-reduce:transition-none"
            style={{ backgroundColor: tone }}
          />
          {status.label}
        </p>
      </div>

      {/* Scrubber */}
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Time during the king tide week"
        aria-valuemin={0}
        aria-valuemax={Math.round((endMs - startMs) / HOUR_MS)}
        aria-valuenow={hoursIn}
        aria-valuetext={valueText}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={onKeyDown}
        className={`relative ${compact ? "mt-4" : "mt-8"} select-none outline-offset-4 focus-visible:outline-1 focus-visible:outline-white ${
          dragging ? "cursor-grabbing" : "cursor-ew-resize"
        }`}
        style={{ touchAction: "pan-y" }}
      >
        <svg
          width={width}
          height={HEIGHT}
          aria-hidden="true"
          className="block overflow-visible font-display"
        >
          <defs>
            <linearGradient id={gradWater} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={WATER.light} stopOpacity="0.55" />
              <stop offset="50%" stopColor={WATER.deep} stopOpacity="0.28" />
              <stop offset="100%" stopColor={WATER.deep} stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={gradLine} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={WATER.light} />
              <stop offset="100%" stopColor={WATER.deep} />
            </linearGradient>
            <clipPath id={clipStreet}>
              <rect
                x={0}
                y={-50}
                width={width}
                height={Math.max(0, streetY + 50)}
              />
            </clipPath>
            {wallY !== null && (
              <clipPath id={clipWall}>
                <rect
                  x={0}
                  y={-50}
                  width={width}
                  height={Math.max(0, wallY + 50)}
                />
              </clipPath>
            )}
            <filter id={glow} x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
          </defs>

          {/* Daylight bands and midnights */}
          {daylight.map((s) => (
            <rect
              key={s.startMs}
              x={x(s.startMs)}
              y={0}
              width={Math.max(0, x(s.endMs) - x(s.startMs))}
              height={base}
              fill={INK.white}
              opacity={0.04}
            />
          ))}
          {days.map((ms) => (
            <line
              key={ms}
              x1={x(ms)}
              x2={x(ms)}
              y1={0}
              y2={base}
              stroke={INK.white}
              strokeOpacity={0.14}
            />
          ))}
          <line
            x1={0}
            x2={width}
            y1={base}
            y2={base}
            stroke={INK.white}
            strokeOpacity={0.35}
          />

          {/* Water: the only color in the frame */}
          <path d={water} fill={`url(#${gradWater})`} />
          <path
            d={water}
            clipPath={`url(#${clipStreet})`}
            fill={HOT}
            opacity={0.35}
          />
          {wallY !== null && (
            <path
              d={water}
              clipPath={`url(#${clipWall})`}
              fill={HOT}
              opacity={0.6}
            />
          )}
          {shownExtra > 0.01 && (
            <path
              d={predictedLine}
              fill="none"
              stroke={INK.white}
              strokeOpacity={0.3}
              strokeDasharray="1 3"
            />
          )}
          <path
            d={line}
            fill="none"
            stroke={`url(#${gradLine})`}
            strokeWidth={5}
            opacity={0.45}
            filter={`url(#${glow})`}
          />
          <path
            d={line}
            fill="none"
            stroke={`url(#${gradLine})`}
            strokeWidth={1.25}
          />

          {/* Time above the street, ticked along the floor */}
          {flooded.map((s) => (
            <rect
              key={s.startMs}
              x={x(s.startMs)}
              y={base - 3}
              width={Math.max(2, Math.min(width, x(s.endMs)) - x(s.startMs))}
              height={3}
              fill={HOT}
            />
          ))}

          {/* Street and wall */}
          <line
            x1={0}
            x2={width}
            y1={streetY}
            y2={streetY}
            stroke={INK.white}
            strokeOpacity={0.85}
            strokeDasharray="2 3"
          />
          <text
            x={0}
            y={streetY - 6}
            fill={INK.white}
            className="text-[9px] uppercase tracking-[0.16em]"
          >
            Street {streetFt.toFixed(1)}
          </text>
          {wallY !== null && wallFt !== null && (
            <g>
              <line
                x1={0}
                x2={width}
                y1={wallY}
                y2={wallY}
                stroke={INK.white}
                strokeOpacity={0.5}
              />
              <text
                x={width}
                y={wallY - 6}
                textAnchor="end"
                fill={INK.mid}
                className="text-[9px] uppercase tracking-[0.16em]"
              >
                Wall {wallFt.toFixed(1)}
              </text>
            </g>
          )}

          {/* Daily peaks */}
          {briefing.tides.peaks.map((p) => {
            const ms = Date.parse(p.t);
            const s = ms === peakMs ? 6 : 4;
            return (
              <rect
                key={p.t}
                x={x(ms) - s / 2}
                y={y(p.predictedFt + shownExtra) - s / 2}
                width={s}
                height={s}
                fill={ms === peakMs ? INK.white : "none"}
                stroke={INK.white}
                strokeOpacity={0.8}
              />
            );
          })}

          {/* Day labels */}
          {days
            .filter((ms) => ms + DAY_MS / 2 <= endMs)
            .map((ms) => (
              <text
                key={ms}
                x={x(ms + DAY_MS / 2)}
                y={HEIGHT - 6}
                textAnchor="middle"
                fill={INK.mid}
                className="text-[9px] uppercase tracking-[0.16em]"
              >
                {width < 420
                  ? pacificDayShort(ms + DAY_MS / 2).split(" ")[1]
                  : pacificDayShort(ms + DAY_MS / 2)}
              </text>
            ))}

          {/* Playhead */}
          <line x1={headX} x2={headX} y1={0} y2={base} stroke={INK.white} />
          <rect
            x={headX - 4}
            y={headY - 4}
            width={8}
            height={8}
            fill={INK.void}
            stroke={tone}
            strokeWidth={1.5}
          />
          <rect
            x={headX - 6}
            y={base - 6}
            width={12}
            height={12}
            fill={dragging ? INK.void : INK.white}
            stroke={INK.white}
          />
        </svg>
      </div>

      {!compact && (
        <ul
          aria-hidden="true"
          className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-display text-[9px] uppercase tracking-[0.16em] text-[#cfcfcf]"
        >
          <li className="flex items-center gap-2">
            <span className="h-2 w-4 border border-white/30 bg-white/10" />{" "}
            Daylight
          </li>
          <li className="flex items-center gap-2">
            <span className="h-2 w-4 bg-[#ff4d4d]/60" /> Above your street
          </li>
          <li className="flex items-center gap-2">
            <span className="h-2 w-4 border border-white" /> Daily peak
          </li>
        </ul>
      )}

      {/* Transport */}
      <div
        className={`${compact ? "mt-4" : "mt-8"} flex flex-wrap items-center gap-3`}
      >
        <button
          type="button"
          onClick={store.togglePlay}
          aria-pressed={playing}
          className={ui.ghost}
        >
          {playing ? (
            <svg
              aria-hidden="true"
              width="10"
              height="10"
              viewBox="0 0 10 10"
              fill="currentColor"
            >
              <rect x="1" y="0" width="3" height="10" />
              <rect x="6" y="0" width="3" height="10" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              width="10"
              height="10"
              viewBox="0 0 10 10"
              fill="currentColor"
            >
              <path d="M1 0v10l8.5-5Z" />
            </svg>
          )}
          {playing ? "Pause" : "Play the week"}
        </button>

        <div
          role="group"
          aria-label="Playback speed, simulated hours per second"
          className="flex border border-white/40"
        >
          {SPEEDS.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              aria-label={`${s} ${s === 1 ? "hour" : "hours"} per second`}
              onClick={() => store.set({ hoursPerSecond: s })}
              className={`${ui.segment(speed === s)} ${i ? "border-l border-white/40" : ""}`}
            >
              {s}×
            </button>
          ))}
        </div>

        <button type="button" onClick={store.jumpToPeak} className={ui.ghost}>
          <svg
            aria-hidden="true"
            width="8"
            height="8"
            viewBox="0 0 8 8"
            fill="currentColor"
          >
            <rect width="8" height="8" />
          </svg>
          Jump to peak
        </button>
      </div>
      {!compact && (
        <p className="mt-4 max-w-prose font-sans text-xs font-light text-[#cfcfcf]">
          Drag across the week or use the arrow keys (Shift jumps 6 hours).
          Speed is simulated hours per second.
        </p>
      )}
    </section>
  );
}
