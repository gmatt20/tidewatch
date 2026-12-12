import type { ReactNode } from "react";
import type { Briefing } from "@/lib/types";
import { ActionList } from "./ActionList";
import { Alerts } from "./Alerts";
import { Resources } from "./Resources";
import { RiskBadge } from "./RiskBadge";
import { TideChart } from "./TideChart";

const DEGRADED_LABEL: Record<Briefing["degraded"][number], string> = {
  research: "the search for city updates",
  brief: "the written plan (showing a standard checklist instead)",
  alerts: "National Weather Service alerts",
  offset: "recent harbor levels (using a standard estimate instead)",
};

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-md bg-surface p-6 shadow-[0_1px_2px_rgba(40,37,59,0.04),0_4px_16px_rgba(40,37,59,0.05)] sm:p-8">
      <h2 className="font-ui text-sm tracking-[0.28px] text-ink-secondary uppercase">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function BriefingView({ briefing, mock }: { briefing: Briefing; mock: boolean }) {
  const { location, tides, degraded } = briefing;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-8 sm:py-16">
      {mock && (
        <p className="rounded-sm bg-primary/10 px-4 py-3 font-ui text-sm text-ink">
          Showing <strong className="font-heading">sample data</strong> for a Balboa Island address while the live
          briefing service is being built.
        </p>
      )}
      {degraded.length > 0 && (
        <p className="rounded-sm bg-risk-watch/10 px-4 py-3 font-ui text-sm text-ink">
          Some parts are missing from this briefing: {degraded.map((d) => DEGRADED_LABEL[d]).join(", ")}.
        </p>
      )}

      <div>
        <p className="font-ui text-sm tracking-[0.28px] text-ink-secondary uppercase">{location.neighborhood}</p>
        <h2 className="mt-2 font-heading text-[clamp(1.5rem,3vw,1.75rem)] leading-[1.2] tracking-[0.42px]">
          {location.matchedAddress}
        </h2>
      </div>

      <RiskBadge briefing={briefing} />

      <p className="max-w-3xl font-heading text-[clamp(1.125rem,2.4vw,1.5rem)] leading-[1.3] tracking-[0.48px]">
        {briefing.summary}
      </p>

      <Card title="Tides, Dec 22–26 (feet above NAVD88)">
        <TideChart briefing={briefing} />
        <p className="mt-4 font-text text-sm leading-[1.4] text-slate">
          {tides.offset.note}{" "}
          <a href={tides.offset.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            Source ↗
          </a>
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title="Your plan">
          <ActionList actions={briefing.actions} />
        </Card>
        <div className="space-y-6">
          <Card title="Weather alerts">
            <Alerts alerts={briefing.alerts} unavailable={degraded.includes("alerts")} />
          </Card>
          <Card title="Local resources">
            <Resources resources={briefing.resources} />
          </Card>
        </div>
      </div>
    </div>
  );
}
