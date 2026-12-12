"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { Briefing } from "@/lib/types";
import { ActionList } from "./ActionList";
import { Alerts } from "./Alerts";
import { NerdPanel } from "./experience/NerdPanel";
import { ScenarioControls } from "./experience/ScenarioControls";
import { SceneBoundary, useWebGL } from "./experience/SceneBoundary";
import { Timeline } from "./experience/Timeline";
import { Resources } from "./Resources";
import { RiskBadge } from "./RiskBadge";
import { TideChart } from "./TideChart";

const FloodScene = dynamic(() => import("./experience/FloodScene"), { ssr: false });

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

/** The lot close-up. Hidden (not broken) when WebGL is missing or the scene throws. */
function Stage() {
  if (!useWebGL()) return null;
  return (
    <div className="relative h-[62svh] min-h-[360px] w-full sm:h-[72svh]">
      <SceneBoundary fallback={null}>
        <FloodScene />
      </SceneBoundary>
    </div>
  );
}

export function BriefingView({ briefing, mock }: { briefing: Briefing; mock: boolean }) {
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
        </div>
      </div>

      <Stage />

      <div className="mx-auto max-w-6xl space-y-16 px-4 sm:px-8">
        <Timeline />
        <ScenarioControls />

        <RiskBadge briefing={briefing} />

        <p className="mx-auto max-w-3xl text-center text-[clamp(1.05rem,2vw,1.3rem)] leading-relaxed font-light text-mist">
          {briefing.summary}
        </p>

        <Section eyebrow="Tides · Dec 22–26 · feet NAVD88" title="Hover, drag, explore">
          <TideChart />
          <NerdPanel className="mt-10" />
        </Section>

        <div className="grid gap-16 lg:grid-cols-[3fr_2fr]">
          <Section eyebrow="Your plan" title="Get ready before the 22nd">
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
