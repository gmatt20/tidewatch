"use client";

/**
 * Shared state for the interactive views: the current time, playback and the
 * what-if controls. One store per briefing.
 *
 * - React UI reads with `useExperience(selector)`.
 * - The 3D scene reads `useExperienceStore().getState()` inside `useFrame`, so it
 *   never re-renders React at 60 fps.
 */
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Briefing } from "@/lib/types";
import { extraFor, predictedAt, toPoints, waterStatus, type Scenario, type TidePoint } from "./model";

export type ExperienceState = {
  tMs: number;
  playing: boolean;
  /** Simulated hours per real second while playing. */
  hoursPerSecond: number;
  scenario: Scenario;
  customExtraFt: number;
  /** What-if wall height. Starts at the seawall height, or null when unknown. */
  wallFt: number | null;
};

type Listener = () => void;

export type ExperienceStore = ReturnType<typeof createStore>;

function createStore(briefing: Briefing, initial: Partial<ExperienceState> = {}) {
  const points = toPoints(briefing);
  const startMs = points[0].ms;
  const endMs = points[points.length - 1].ms;
  const peakMs = Date.parse(briefing.risk.peak.t);

  let state: ExperienceState = {
    tMs: peakMs,
    playing: false,
    hoursPerSecond: 3,
    scenario: "expected",
    customExtraFt: briefing.tides.offset.expectedFt,
    wallFt: briefing.seawall.heightFt,
    ...initial,
  };
  const listeners = new Set<Listener>();

  const set = (patch: Partial<ExperienceState>) => {
    state = { ...state, ...patch };
    if (patch.tMs !== undefined) state.tMs = Math.min(endMs, Math.max(startMs, state.tMs));
    listeners.forEach((l) => l());
  };

  const extraFt = (s: ExperienceState = state) => extraFor(s.scenario, briefing.tides.offset, s.customExtraFt);
  const levelAt = (ms: number, s: ExperienceState = state) => predictedAt(points, ms) + extraFt(s);

  return {
    briefing,
    points: points as readonly TidePoint[],
    startMs,
    endMs,
    peakMs,
    getState: () => state,
    subscribe: (l: Listener) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    set,
    extraFt,
    levelAt,
    /** Water status at the current time and scenario. */
    status: (s: ExperienceState = state) => waterStatus(levelAt(s.tMs, s), briefing.elevation.streetFt, s.wallFt),
    jumpToPeak: () => set({ tMs: peakMs, playing: false }),
    togglePlay: () => {
      if (!state.playing && state.tMs >= endMs) set({ tMs: startMs });
      set({ playing: !state.playing });
    },
  };
}

const Ctx = createContext<ExperienceStore | null>(null);

export function ExperienceProvider({
  briefing,
  initial,
  children,
}: {
  briefing: Briefing;
  /** Starting state, e.g. `{ playing: true }` for the idle hero. Read once. */
  initial?: Partial<ExperienceState>;
  children: ReactNode;
}) {
  const [store] = useState(() => createStore(briefing, initial));

  // Playback loop. Loops back to the start at the end of the week.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const s = store.getState();
      if (s.playing) {
        const next = s.tMs + dt * s.hoursPerSecond * 3_600_000;
        store.set({ tMs: next > store.endMs ? store.startMs : next });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [store]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useExperienceStore(): ExperienceStore {
  const store = useContext(Ctx);
  if (!store) throw new Error("useExperienceStore must be used inside <ExperienceProvider>");
  return store;
}

/** Subscribe to a slice of state. Return primitives (or memoize) to avoid extra renders. */
export function useExperience<T>(selector: (s: ExperienceState, store: ExperienceStore) => T): T {
  const store = useExperienceStore();
  const get = useMemo(() => () => selector(store.getState(), store), [store, selector]);
  return useSyncExternalStore(store.subscribe, get, get);
}
