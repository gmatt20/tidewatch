"use client";

/** "For tide nerds": station, datums, offsets, sources and the raw daily peaks. */
import { useId, useState, type ReactNode } from "react";
import { pacificClock, pacificDayShort } from "@/components/format";
import type { Briefing } from "@/lib/types";
import { SCENARIO_LABEL, extraFor, predictedAt, type Scenario, type TidePoint } from "./model";
import { useExperience, useExperienceStore, type ExperienceState } from "./store";
import { HOT, momentLabel, ui } from "./Timeline";

const selT = (s: ExperienceState) => s.tMs;
const selScenario = (s: ExperienceState) => s.scenario;
const selCustom = (s: ExperienceState) => s.customExtraFt;
const selWall = (s: ExperienceState) => s.wallFt;

const ELEVATION_SOURCE: Record<Briefing["elevation"]["source"], string> = {
  epqs: "USGS Elevation Point Query Service (3DEP lidar at your address)",
  "3dep": "USGS 3D Elevation Program lidar",
  seed: "Neighborhood estimate (no lookup for this address)",
};

const BASIS: Record<Briefing["tides"]["offset"]["basis"], string> = {
  "harbor-gauge": "Measured at the Newport Harbor gauge",
  fallback: "Fallback estimate (harbor gauge unavailable)",
};

const f2 = (x: number) => `${x.toFixed(2)} ft`;
const signed = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(2)} ft`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 border-t border-white/15 py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className={ui.label}>{label}</dt>
      <dd className="font-sans text-sm font-light text-[#f5f5f7] tabular-nums">{children}</dd>
    </div>
  );
}

const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white"
  >
    {children}
  </a>
);

export function NerdPanel({ className = "", defaultOpen = false }: { className?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const store = useExperienceStore();
  const { briefing } = store;
  const { tides, elevation, seawall } = briefing;
  const { offset } = tides;
  const points = store.points as TidePoint[];
  const streetFt = elevation.streetFt;

  const tMs = useExperience(selT);
  const scenario = useExperience(selScenario);
  const customExtraFt = useExperience(selCustom);
  const wallFt = useExperience(selWall);

  const extra = extraFor(scenario, offset, customExtraFt);
  const predicted = predictedAt(points, tMs);
  const level = predicted + extra;
  const toMllw = (navd: number) => navd - tides.mllwToNavd88Ft;

  // Which peak column matches the current scenario.
  const col: Record<Scenario, "predicted" | "expected" | "worst" | null> = {
    predicted: "predicted",
    expected: "expected",
    worst: "worst",
    custom: null,
  };
  const activeCol = col[scenario];
  const nearestPeak = tides.peaks.reduce((best, p) =>
    Math.abs(Date.parse(p.t) - tMs) < Math.abs(Date.parse(best.t) - tMs) ? p : best,
  );

  const cellTone = (ftVal: number) =>
    wallFt !== null && ftVal > wallFt ? HOT : ftVal > streetFt ? "#f5f5f7" : "#cfcfcf";

  return (
    <section aria-label="For tide nerds" className={`border-y border-white/30 text-white ${className}`}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 w-full items-center justify-between gap-4 py-4 text-left"
        >
          <span>
            <span className="block font-display text-sm uppercase tracking-[0.19em]">For tide nerds</span>
            <span className="mt-1.5 block font-sans text-xs font-light text-[#cfcfcf]">
              Station, datums, the harbor offset and the raw peaks.
            </span>
          </span>
          <span
            aria-hidden="true"
            className={`relative size-4 shrink-0 transition-transform duration-300 motion-reduce:transition-none ${
              open ? "rotate-45" : ""
            }`}
          >
            <span className="absolute inset-x-0 top-1/2 h-px bg-white" />
            <span className="absolute inset-y-0 left-1/2 w-px bg-white" />
          </span>
        </button>
      </h2>

      <div
        id={contentId}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          {/* At the cursor */}
          <div className="pb-6">
            <p className={ui.label}>At the cursor · {momentLabel(tMs)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
              {[
                ["NOAA predicted", f2(predicted), `${f2(toMllw(predicted))} MLLW`],
                [SCENARIO_LABEL[scenario], f2(level), `${signed(extra)} extra`],
                ["Vs. your street", signed(level - streetFt), `street ${f2(streetFt)}`],
                ["Vs. the wall", wallFt === null ? "unknown" : signed(level - wallFt), wallFt === null ? "no confirmed height" : `wall ${f2(wallFt)}`],
              ].map(([k, v, sub]) => (
                <div key={k}>
                  <dt className={ui.label}>{k}</dt>
                  <dd className="mt-1.5 font-display text-lg font-extralight tabular-nums">{v}</dd>
                  <dd className="font-sans text-xs font-light text-[#cfcfcf] tabular-nums">{sub}</dd>
                </div>
              ))}
            </dl>
          </div>

          <dl>
            <Row label="Station">
              NOAA <Ext href={`https://tidesandcurrents.noaa.gov/stationhome.html?id=${tides.stationId}`}>{tides.stationId}</Ext>{" "}
              (Newport Bay entrance), predictions every 30 min.
            </Row>
            <Row label="Datum">
              MLLW → NAVD88: add {signed(tides.mllwToNavd88Ft)}. NOAA measures tides from mean lower low water;
              street elevations use the NAVD88 land survey datum, so every prediction is shifted onto the same ruler.
            </Row>
            <Row label="Harbor offset">
              Expected {signed(offset.expectedFt)} · worst case {signed(offset.worstCaseFt)} (the city&apos;s 22-inch
              scenario).
              <br />
              {BASIS[offset.basis]}, {offset.daysUsed} {offset.daysUsed === 1 ? "day" : "days"} of data. {offset.note}{" "}
              <Ext href={offset.sourceUrl}>Source</Ext>
              {briefing.degraded.includes("offset") && (
                <span className="mt-1 block text-[#cfcfcf]">The live offset lookup failed, so this is a fallback.</span>
              )}
            </Row>
            <Row label="Street elevation">
              {f2(streetFt)} {elevation.datum} · {ELEVATION_SOURCE[elevation.source]}
            </Row>
            <Row label="Seawall">
              {seawall.heightFt === null ? "No height with a confirmed datum." : `About ${f2(seawall.heightFt)} NAVD88 (approximate).`}{" "}
              {seawall.note}
              {seawall.sourceUrl && (
                <>
                  {" "}
                  <Ext href={seawall.sourceUrl}>Source</Ext>
                </>
              )}
            </Row>
          </dl>

          {/* Peaks table */}
          <div className="border-t border-white/15 pt-4 pb-6">
            <p className={ui.label}>Daily high tides · ft NAVD88 · tap a row to go there</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[20rem] border-collapse text-left tabular-nums">
                <thead>
                  <tr className="border-b border-white/30">
                    {[
                      ["Day", null],
                      ["Time", null],
                      ["Predicted", "predicted"],
                      ["Expected", "expected"],
                      ["Worst", "worst"],
                    ].map(([h, key]) => (
                      <th
                        key={h}
                        scope="col"
                        className={`py-2 pr-3 font-display text-[9px] font-normal uppercase tracking-[0.16em] ${
                          key && key === activeCol ? "text-white" : "text-[#cfcfcf]"
                        } ${key ? "text-right" : ""}`}
                      >
                        {h}
                        {key && key === activeCol && <span className="sr-only"> (current scenario)</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tides.peaks.map((p) => {
                    const ms = Date.parse(p.t);
                    const here = p === nearestPeak;
                    const cell = (v: number, key: string) => (
                      <td
                        className={`py-2.5 pr-3 text-right font-sans text-sm font-light ${
                          key === activeCol ? "bg-white/10" : ""
                        }`}
                        style={{ color: cellTone(v) }}
                      >
                        {v.toFixed(2)}
                      </td>
                    );
                    return (
                      <tr
                        key={p.t}
                        onClick={() => store.set({ tMs: ms, playing: false })}
                        className={`cursor-pointer border-b border-white/10 transition-colors hover:bg-white/5 ${
                          here ? "outline-1 -outline-offset-1 outline-white/60" : ""
                        }`}
                      >
                        <th scope="row" className="py-2.5 pr-3 font-display text-[10px] font-normal uppercase tracking-[0.14em]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              store.set({ tMs: ms, playing: false });
                            }}
                            className="-my-2.5 min-h-11 text-left"
                            aria-label={`Go to ${momentLabel(ms)}`}
                          >
                            {pacificDayShort(ms)}
                          </button>
                        </th>
                        <td className="py-2.5 pr-3 font-sans text-sm font-light text-[#cfcfcf]">{pacificClock(p.t)}</td>
                        {cell(p.predictedFt, "predicted")}
                        {cell(p.expectedFt, "expected")}
                        {cell(p.worstCaseFt, "worst")}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 font-sans text-xs font-light text-[#cfcfcf]">
              White values sit above your street ({f2(streetFt)}); red values top the wall
              {wallFt === null ? " (unknown here)" : ` (${f2(wallFt)})`}. Custom what-if adds {signed(customExtraFt)} to
              the predicted column.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
