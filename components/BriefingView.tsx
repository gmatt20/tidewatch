"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import type { Briefing } from "@/lib/types";
import { ActionList } from "./ActionList";
import { Alerts } from "./Alerts";
import { NerdPanel } from "./experience/NerdPanel";
import { ScenarioControls } from "./experience/ScenarioControls";
import { SceneBoundary, useWebGL } from "./experience/SceneBoundary";
import { Timeline } from "./experience/Timeline";
import { pacificTime } from "./format";
import { rangeLabel, type DateRange } from "@/lib/range";
import { Resources } from "./Resources";
import { RiskBadge } from "./RiskBadge";
import { TideChart } from "./TideChart";

const FloodScene = dynamic(() => import("./experience/FloodScene"), { ssr: false });
const CityScene = dynamic(() => import("./experience/CityScene"), { ssr: false });
const BlockScene = dynamic(() => import("./experience/BlockScene"), { ssr: false });

type View = "neighborhood" | "block" | "section";

const VIEW_LABEL: Record<View, string> = {
  neighborhood: "Neighborhood",
  block: "Your block",
  section: "Cross-section",
};

const DEGRADED_LABEL: Record<Briefing["degraded"][number], string> = {
  research: "the search for city updates",
  brief: "the written plan (showing a standard checklist instead)",
  alerts: "National Weather Service alerts",
  offset: "recent harbor levels (using a standard estimate instead)",
};

function Section({ eyebrow, title, children }: { eyebrow: string; title?: string; children: ReactNode }) {
  return (
    <section className="border-t border-mist/15 pt-10">
      <p className="font-display text-[10px] tracking-[0.25em] text-ash uppercase">{eyebrow}</p>
      {title && (
        <h2 className="mt-3 font-display text-[clamp(1.1rem,2.4vw,1.6rem)] leading-tight font-extralight tracking-[0.08em] uppercase">
          {title}
        </h2>
      )}
      <div className="mt-8">{children}</div>
    </section>
  );
}

/**
 * The 3D stage: your neighborhood on the city map, the real block around a demo
 * address, or the cut-away lot. All three follow the shared tide store, so the
 * timeline and what-if controls below drive them. Hidden (not broken) when
 * WebGL is missing or a scene throws.
 */
function Stage({ briefing, blockId }: { briefing: Briefing; blockId: string | null }) {
  const [view, setView] = useState<View>("neighborhood");
  const webgl = useWebGL();
  if (!webgl) return null;

  const views: View[] = blockId ? ["neighborhood", "block", "section"] : ["neighborhood", "section"];
  const { lat, lon } = briefing.location;

  return (
    <div className="relative h-[62svh] min-h-[360px] w-full sm:h-[72svh]">
      <SceneBoundary key={view} fallback={null}>
        {view === "neighborhood" && (
          <CityScene markers={[{ id: "you", label: "Your street", lat, lon }]} focusId="you" />
        )}
        {view === "block" && <BlockScene blockId={blockId} />}
        {view === "section" && <FloodScene />}
      </SceneBoundary>

      <div
        role="group"
        aria-label="3D view"
        className="absolute top-3 left-1/2 z-30 flex -translate-x-1/2 border border-mist/40 bg-void/70"
      >
        {views.map((v, i) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={`h-9 cursor-pointer px-3 font-display text-[10px] tracking-[0.15em] whitespace-nowrap uppercase transition-colors sm:px-4 ${
              i ? "border-l border-mist/40" : ""
            } ${view === v ? "bg-mist text-void" : "text-ash hover:text-mist"}`}
          >
            {VIEW_LABEL[v]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BriefingView({
  briefing,
  mock,
  blockId = null,
  range,
}: {
  briefing: Briefing;
  mock: boolean;
  range: DateRange;
  /** Demo block with real buildings, when the address is one of the demos. */
  blockId?: string | null;
}) {
  const { location, degraded } = briefing;

  return (
    <div className="pb-24">
      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-16 sm:px-8">
        {mock && (
          <p className="border border-mist/25 px-4 py-3 text-sm font-light text-ash">
            Showing <span className="text-mist">sample data</span> for a Balboa Island address while the live briefing
            service is being built.
          </p>
        )}
        {degraded.length > 0 && (
          <p className="border border-flood/50 px-4 py-3 text-sm font-light text-ash">
            Some parts are missing from this briefing: {degraded.map((d) => DEGRADED_LABEL[d]).join(", ")}.
          </p>
        )}
        <div className="pt-6 text-center">
          <p className="font-display text-[10px] tracking-[0.25em] text-ash uppercase">{location.neighborhood}</p>
          <h2 className="mt-3 font-display text-[clamp(1.2rem,3vw,2rem)] leading-tight font-extralight tracking-[0.08em] uppercase">
            {location.matchedAddress}
          </h2>
          <p className="mt-3 text-xs font-light text-ash">
            Briefing generated {pacificTime(briefing.generatedAt)}
            {briefing.cached && " · prepared ahead for the demo"}
          </p>
        </div>
      </div>

      <Stage briefing={briefing} blockId={blockId} />

      <div className="mx-auto max-w-6xl space-y-16 px-4 sm:px-8">
        <Timeline />
        <ScenarioControls />

        <RiskBadge briefing={briefing} />

        <p className="mx-auto max-w-3xl text-center text-[clamp(1.05rem,2vw,1.3rem)] leading-relaxed font-light text-mist">
          {briefing.summary}
        </p>

        <Section eyebrow={`Tides · ${rangeLabel(range).replaceAll("-", "–")} · feet NAVD88`} title="Hover, drag, explore">
          <TideChart />
          <NerdPanel className="mt-10" />
        </Section>

        <div className="grid gap-16 lg:grid-cols-[3fr_2fr]">
          <Section eyebrow="Your plan" title={`Get ready before ${pacificTime(briefing.risk.peak.t).split(",").slice(0, 2).join(",")}`}>
            <ActionList actions={briefing.actions} />
          </Section>
          <div className="space-y-16">
            <Section eyebrow="Weather alerts">
              <Alerts alerts={briefing.alerts} unavailable={degraded.includes("alerts")} />
            </Section>
            <Section eyebrow="Local resources">
              <Resources resources={briefing.resources} />
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}
