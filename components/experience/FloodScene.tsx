"use client";

/**
 * The hero 3D view: a glowing cut-away diorama of one waterfront lot floating
 * in a dark void over a wet mirror floor. Everything is driven by the shared
 * experience store, read inside useFrame so React never re-renders per frame.
 *
 * Render inside <ExperienceProvider>. Load with next/dynamic({ ssr: false }).
 */
import { useMemo, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  CalloutLayer,
  CalloutProjector,
  useCalloutRegistry,
  type Callout,
  type CalloutAnchor,
} from "./callouts";
import { useExperience, useExperienceStore, type ExperienceState, type ExperienceStore } from "./store";
import { LAYOUT, ROOT_OFFSET, yFt } from "./scene/constants";
import { SimContext, createSim, stepSim, useSim, type Sim } from "./scene/sim";
import { Terrain, ReflectiveFloor } from "./scene/Terrain";
import { BayWater, FloodWater, Spill } from "./scene/Water";
import { Seawall } from "./scene/Seawall";
import { Props } from "./scene/Props";
import { LevelLines, TideStaff } from "./scene/Gauge";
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

const FRONT_Z = LAYOUT.z1 + 0.6;

/** Local diorama point to world space. */
const world = (out: THREE.Vector3, x: number, ft: number, z: number) =>
  out.set(x + ROOT_OFFSET[0], yFt(ft) + ROOT_OFFSET[1], z + ROOT_OFFSET[2]);

const selStatus = (s: ExperienceState, store: ExperienceStore) => {
  const st = store.status(s);
  return `${st.state}|${st.label}|${st.levelFt.toFixed(1)}`;
};
const selWall = (s: ExperienceState) => s.wallFt;

export default function FloodScene() {
  const store = useExperienceStore();
  const reduced = usePrefersReducedMotion();
  const simRef = useRef<Sim>(createSim(store.briefing.elevation.streetFt));
  const streetFt = store.briefing.elevation.streetFt;
  const registry = useCalloutRegistry();

  const [state, label, levelText] = useExperience(selStatus).split("|");
  const wall = useExperience(selWall);
  const originalWall = store.briefing.seawall.heightFt;
  const isWhatIf = wall !== null && originalWall !== null && Math.abs(wall - originalWall) > 0.05;

  const anchors = useMemo<CalloutAnchor[]>(
    () => [
      {
        id: "water",
        side: "left",
        locate: (out) => (world(out, LAYOUT.bayX0 + 7, simRef.current.level.x, FRONT_Z), true),
      },
      {
        id: "street",
        side: "right",
        locate: (out) => (world(out, (LAYOUT.walkX1 + LAYOUT.streetX1) / 2, streetFt, FRONT_Z), true),
      },
      {
        id: "wall",
        side: "right",
        locate: (out) => {
          const sim = simRef.current;
          if (!sim.hasWall) return false;
          world(out, LAYOUT.wallX1, sim.wall.x, FRONT_Z);
          return true;
        },
      },
    ],
    [streetFt],
  );

  const callouts: Callout[] = [
    {
      id: "water",
      tone: state === "over-wall" ? "hot" : "default",
      content: (
        <>
          {label}
          <br />
          <span className="text-ash">Water {levelText} ft NAVD88</span>
        </>
      ),
    },
    { id: "street", content: `Your street ${streetFt.toFixed(1)} ft` },
    ...(wall === null
      ? []
      : [
          {
            id: "wall",
            tone: state === "over-wall" ? ("hot" as const) : ("default" as const),
            content: (
              <>
                {isWhatIf ? `What-if wall ${wall.toFixed(1)} ft` : `Seawall ~${wall.toFixed(1)} ft (approx.)`}
                <br />
                <span className="text-ash">Drag the top to change</span>
              </>
            ),
          },
        ]),
  ];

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
        camera={{ position: [96, 60, 150], fov: 34, near: 1, far: 2000 }}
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
          </group>
          <CameraRig reduced={reduced} />
          <CalloutProjector anchors={anchors} registry={registry} />
        </SimContext.Provider>
      </Canvas>
      <CalloutLayer callouts={callouts} registry={registry} />
    </div>
  );
}
