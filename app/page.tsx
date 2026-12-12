"use client";

import { useRef, useState } from "react";
import type { Briefing } from "@/lib/types";
import { BriefingView } from "@/components/BriefingView";
import { fetchBriefing } from "@/components/client";
import { Hero, Wordmark } from "@/components/Hero";
import { LoadingSteps } from "@/components/LoadingSteps";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; briefing: Briefing; mock: boolean }
  | { status: "error"; message: string; address: string };

/** Sample data returns instantly; hold briefly so the steps read as progress. */
const MOCK_MIN_MS = 2400;

export default function Home() {
  const [state, setState] = useState<State>({ status: "idle" });
  const request = useRef(0);
  const results = useRef<HTMLElement>(null);

  const run = async (address: string) => {
    const id = ++request.current;
    setState({ status: "loading" });
    requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: "smooth", block: "start" }));

    const params = new URLSearchParams(window.location.search);
    const started = Date.now();
    const result = await fetchBriefing(address, {
      cached: params.get("cached") === "1",
      mock: params.get("mock") === "1",
    });
    if (result.ok && result.mock) {
      await new Promise((r) => setTimeout(r, Math.max(0, MOCK_MIN_MS - (Date.now() - started))));
    }
    if (id !== request.current) return;

    setState(
      result.ok
        ? { status: "done", briefing: result.briefing, mock: result.mock }
        : { status: "error", message: result.message, address },
    );
  };

  return (
    <>
      <Hero busy={state.status === "loading"} onSubmit={run} />

      <main ref={results} className="min-h-[40vh] scroll-mt-4">
        {state.status === "loading" && <LoadingSteps />}
        {state.status === "done" && <BriefingView briefing={state.briefing} mock={state.mock} />}
        {state.status === "error" && (
          <section role="alert" className="mx-auto max-w-md px-4 py-20 text-center">
            <p className="font-text text-lg leading-[1.35]">{state.message}</p>
            <button
              type="button"
              onClick={() => run(state.address)}
              className="mt-6 h-10 cursor-pointer rounded-pill bg-primary/10 px-5 font-ui text-ink hover:bg-primary/15"
            >
              Try again
            </button>
          </section>
        )}
        {state.status === "idle" && (
          <p className="mx-auto max-w-md px-4 py-20 text-center font-text text-ink-secondary">
            Your briefing will appear here.
          </p>
        )}
      </main>

      <footer className="bg-night text-fog">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-12 sm:px-8">
          <Wordmark />
          <p className="max-w-2xl text-xs leading-[1.4] tracking-[0.24px]">
            TideWatch is a hackathon prototype, not an official emergency tool. Tide predictions don&apos;t include
            storm surge, wind or rain, and seawall heights are approximate. Follow the{" "}
            <a href="https://www.newportbeachca.gov/" target="_blank" rel="noopener noreferrer" className="text-on-dark underline">
              City of Newport Beach
            </a>{" "}
            and the{" "}
            <a href="https://www.weather.gov/sgx/" target="_blank" rel="noopener noreferrer" className="text-on-dark underline">
              National Weather Service
            </a>
            .
          </p>
          <p className="text-xs tracking-[0.24px]">Data: NOAA CO-OPS, USGS, US Census, National Weather Service.</p>
        </div>
      </footer>
    </>
  );
}
