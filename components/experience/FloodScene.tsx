"use client";

/**
 * The hero 3D view: a glowing cut-away diorama of one waterfront lot floating
 * in a dark void over a wet mirror floor. Everything is driven by the shared
 * experience store, read inside useFrame so React never re-renders per frame.
 *
 * Render inside <ExperienceProvider>. Load with next/dynamic({ ssr: false }).
 */
import { useRef, useSyncExternalStore } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useExperienceStore, type ExperienceStore } from "./store";
import { ROOT_OFFSET } from "./scene/constants";
import { SimContext, createSim, stepSim, useSim, type Sim } from "./scene/sim";
import { Terrain, ReflectiveFloor } from "./scene/Terrain";
import { BayWater, FloodWater, Spill } from "./scene/Water";
import { Seawall } from "./scene/Seawall";
import { Props } from "./scene/Props";
import { Labels, LevelLines, TideStaff } from "./scene/Gauge";
import { Atmosphere } from "./scene/Atmosphere";
import { CameraRig } from "./scene/CameraRig";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

/** Advances the shared simulation before anything else draws. */
function FrameDriver({ store, reduced }: { store: ExperienceStore; reduced: boolean }) {
  const simRef = useSim();
  useFrame((_, delta) => {
    stepSim(simRef.current, store, Math.min(delta, 1 / 20), reduced);
  }, -1);
  return null;
}

export default function FloodScene() {
  const store = useExperienceStore();
  const reduced = usePrefersReducedMotion();
  const simRef = useRef<Sim>(createSim(store.briefing.elevation.streetFt));
  const streetFt = store.briefing.elevation.streetFt;

  return (
    <div
      className="relative h-full w-full bg-black"
      role="img"
      aria-label="3D model of your waterfront lot showing the water level against the seawall and your street"
    >
      <Canvas
        dpr={[1, 2]}
        shadows
        flat
        camera={{ position: [78, 52, 118], fov: 34, near: 1, far: 2000 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <SimContext.Provider value={simRef}>
          <FrameDriver store={store} reduced={reduced} />
          <Atmosphere />
          <ReflectiveFloor />
          <group position={ROOT_OFFSET}>
            <Terrain streetFt={streetFt} />
            <Seawall store={store} />
            <Props streetFt={streetFt} />
            <TideStaff />
            <LevelLines streetFt={streetFt} />
            <BayWater />
            <FloodWater />
            <Spill />
            <Labels store={store} />
          </group>
          <CameraRig reduced={reduced} />
        </SimContext.Provider>
      </Canvas>
    </div>
  );
}
