"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Briefing } from "@/lib/types";
import { mockBriefing } from "@/lib/mock";
import { BriefingView } from "@/components/BriefingView";
import { fetchBriefing } from "@/components/client";
import { fetchHeroBriefing } from "@/components/heroBriefing";
import type { CityMarker } from "@/components/experience/CityScene";
import { SceneBoundary, useWebGL } from "@/components/experience/SceneBoundary";
import { ExperienceProvider } from "@/components/experience/store";
import { Timeline } from "@/components/experience/Timeline";
import { Hero, Wordmark } from "@/components/Hero";
import { DEMO_ADDRESSES } from "@/lib/demos";
import { LoadingSteps } from "@/components/LoadingSteps";
import { DEFAULT_RANGE, type DateRange } from "@/lib/range";

const CityScene = dynamic(() => import("@/components/experience/CityScene"), { ssr: false });

type State =
  | { status: "idle" }
  | { status: "loading"; demoId?: string }
  | { status: "done"; briefing: Briefing; mock: boolean; demoId?: string; address: string; range: DateRange }
  | { status: "error"; message: string; address: string };

/** Sample data returns instantly; hold briefly so the steps read as progress. */
const MOCK_MIN_MS = 2400;

/** Resolves once at least `ms` have passed since `started` (from `startTimer`). */
const startTimer = () => Date.now();
const waitUntil = (started: number, ms: number) =>
  new Promise((r) => setTimeout(r, Math.max(0, ms - (Date.now() - started))));

/** The demo block (real buildings) near the backend's geocoded location, if any. */
const BLOCK_RADIUS_M = 120;
function blockNear(lat: number, lon: number): string | null {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  const hit = DEMO_ADDRESSES.find((d) => Math.hypot((d.lon - lon) * kx, (d.lat - lat) * 111_320) < BLOCK_RADIUS_M);
  return hit?.id ?? null;
}

const isMockMode = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mock") === "1";

const DEMO_MARKERS: CityMarker[] = DEMO_ADDRESSES.map(({ id, label, lat, lon }) => ({ id, label, lat, lon }));

function City({ markers, focusId }: { markers: CityMarker[]; focusId: string | null }) {
  if (!useWebGL()) return null;
  return (
    <SceneBoundary fallback={null}>
      <CityScene markers={markers} focusId={focusId} locked />
    </SceneBoundary>
  );
}

/** Wraps the hero in a store once the backend tides are in. */
function HeroStage({
  briefing,
  children,
}: {
  briefing: Briefing | null | "failed";
  children: (briefing: Briefing | null) => ReactNode;
}) {
  if (!briefing || briefing === "failed") return <>{children(null)}</>;
  return (
    <ExperienceProvider briefing={briefing} initial={{ playing: true, hoursPerSecond: 3 }}>
      {children(briefing)}
    </ExperienceProvider>
  );
}

export default function Home() {
  const [state, setState] = useState<State>({ status: "idle" });
  // The tide window; Christmas week unless the visitor picks other dates.
  const [range, setRange] = useState<DateRange>(DEFAULT_RANGE);
  // The hero plays the window's tides from the backend; null until they arrive.
  const [hero, setHero] = useState<Briefing | null | "failed">(null);

  useEffect(() => {
    let live = true;
    if (isMockMode()) {
      queueMicrotask(() => live && setHero(mockBriefing));
    } else {
      fetchHeroBriefing(range).then((b) => live && setHero(b ?? "failed"));
    }
    return () => {
      live = false;
    };
  }, [range]);
  const request = useRef(0);
  const results = useRef<HTMLElement>(null);

  const run = async (address: string, demoId?: string, tideWindow: DateRange = range) => {
    const id = ++request.current;
    setState({ status: "loading", demoId });

    const params = new URLSearchParams(window.location.search);
    const started = startTimer();
    const result = await fetchBriefing(address, {
      // Demo chips ask for the pre-built briefing; the backend runs live if there is none.
      cached: Boolean(demoId) || params.get("cached") === "1",
      mock: params.get("mock") === "1",
      range: tideWindow,
    });
    if (result.ok && result.mock) {
      await waitUntil(started, MOCK_MIN_MS);
    }
    if (id !== request.current) return;

    setState(
      result.ok
        ? { status: "done", briefing: result.briefing, mock: result.mock, demoId, address, range: tideWindow }
        : { status: "error", message: result.message, address },
    );
    if (result.ok) {
      setTimeout(() => results.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 900);
    }
  };

  const done = state.status === "done" ? state : null;

  // Show the real geocoded spot. Sample data always points at Balboa Island.
  const { markers, focusId } = useMemo(() => {
    if (!done) {
      return { markers: DEMO_MARKERS, focusId: state.status === "loading" ? (state.demoId ?? null) : null };
    }
    if (done.mock) return { markers: DEMO_MARKERS, focusId: "balboa-island" };
    const { lat, lon } = done.briefing.location;
    return {
      markers: [...DEMO_MARKERS, { id: "you", label: "Your street", lat, lon }],
      focusId: "you",
    };
  }, [done, state]);

  return (
    <>
      {/*
        The city keeps its own store so it never remounts. Tides are
        station-wide, so it plays this week's backend predictions.
      */}
      <HeroStage key={`${range.start}/${range.end}`} briefing={hero}>
        {(heroBriefing) => (
          <Hero
            busy={state.status === "loading"}
            onSubmit={(address, demoId) => run(address, demoId)}
            range={range}
            onRangeChange={(next) => {
              setRange(next);
              setHero(null);
              // A shown briefing follows the new window.
              if (state.status === "done") run(state.address, state.demoId, next);
            }}
            backdrop={heroBriefing ? <City markers={markers} focusId={focusId} /> : null}
            dock={
              heroBriefing ? (
                <>
                  <p className="mb-3 font-display text-[10px] tracking-[0.19em] text-ash/80 uppercase">
                    NOAA tides for this window · readout uses Balboa Island (
                    {heroBriefing.elevation.streetFt.toFixed(1)} ft) as a reference street
                  </p>
                  <Timeline compact />
                </>
              ) : (
                <p className="font-display text-[10px] tracking-[0.19em] text-ash/80 uppercase">
                  {hero === "failed" ? "Tide predictions are unavailable right now" : "Loading tides…"}
                </p>
              )
            }
          />
        )}
      </HeroStage>

      <main ref={results} className="min-h-[20vh] scroll-mt-0">
        {state.status === "loading" && <LoadingSteps />}
        {done && (
          <ExperienceProvider
            key={`${done.briefing.generatedAt}-${done.briefing.location.matchedAddress}-${done.range.start}`}
            briefing={done.briefing}
          >
            <BriefingView
              briefing={done.briefing}
              mock={done.mock}
              blockId={blockNear(done.briefing.location.lat, done.briefing.location.lon)}
              range={done.range}
            />
          </ExperienceProvider>
        )}
        {state.status === "error" && (
          <section role="alert" className="mx-auto max-w-md px-4 py-24 text-center">
            <p className="text-lg leading-relaxed font-light">{state.message}</p>
            <button
              type="button"
              onClick={() => run(state.address)}
              className="mt-8 h-12 cursor-pointer border border-mist/80 px-6 font-display text-[12px] tracking-[0.15em] uppercase transition-colors hover:bg-mist hover:text-void"
            >
              Try again
            </button>
          </section>
        )}
      </main>

      <footer className="border-t border-mist/15 bg-void text-ash">
        <div className="mx-auto max-w-6xl space-y-5 px-4 py-14 sm:px-8">
          <Wordmark />
          <p className="max-w-2xl text-xs leading-relaxed font-light">
            TideWatch is a hackathon prototype, not an official emergency tool. Tide predictions don&apos;t include
            storm surge, wind or rain, and seawall heights are approximate. Follow the{" "}
            <a
              href="https://www.newportbeachca.gov/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mist underline underline-offset-4"
            >
              City of Newport Beach
            </a>{" "}
            and the{" "}
            <a
              href="https://www.weather.gov/sgx/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-mist underline underline-offset-4"
            >
              National Weather Service
            </a>
            .
          </p>
          <p className="font-display text-[10px] tracking-[0.19em] uppercase">
            Data: NOAA CO-OPS · USGS 3DEP · US Census · National Weather Service
          </p>
        </div>
      </footer>
    </>
  );
}
