"use client";

/**
 * The close-up 3D view: the real block around the address, as a white
 * architect's massing model (OpenStreetMap footprints on USGS 3DEP ground)
 * floating in the void, with the bay water, the seawall and the flood.
 *
 * Render inside <ExperienceProvider>. Load with next/dynamic({ ssr: false }).
 * Falls back to the toy diorama (FloodScene) when there is no block for the
 * address or its data fails to load.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import FloodScene from "./FloodScene";
import {
  useExperience,
  useExperienceStore,
  type ExperienceState,
  type ExperienceStore,
} from "./store";
import { SimContext, createSim, stepSim, useSim, type Sim } from "./scene/sim";
import {
  CalloutLayer,
  CalloutProjector,
  useCalloutRegistry,
  type CalloutAnchor,
  type CalloutRegistry,
} from "./callouts";
import { buildBlock, isBlockData, yOf, type Block } from "./block/data";
import {
  Buildings,
  Floor,
  FloodDriver,
  Ground,
  Lights,
  Rig,
  Seawall,
  Stars,
  Water,
  type BlockSim,
} from "./block/parts";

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

type Loaded = { id: string; block: Block | null };

export default function BlockScene({ blockId }: { blockId: string | null }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!blockId) return;
    let alive = true;
    fetch(`/blocks/${encodeURIComponent(blockId)}.json`)
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(`block ${r.status}`)),
      )
      .then((json: unknown) => {
        if (!alive) return;
        setLoaded({
          id: blockId,
          block: isBlockData(json) ? buildBlock(json) : null,
        });
      })
      .catch((err) => {
        console.warn(
          "[TideWatch] block data unavailable, showing the diorama.",
          err,
        );
        if (alive) setLoaded({ id: blockId, block: null });
      });
    return () => {
      alive = false;
    };
  }, [blockId]);

  if (!blockId) return <FloodScene />;
  if (!loaded || loaded.id !== blockId)
    return <div className="h-full w-full bg-black" />;
  if (!loaded.block) return <FloodScene />;
  return <BlockView block={loaded.block} />;
}

function FrameDriver({
  store,
  reduced,
}: {
  store: ExperienceStore;
  reduced: boolean;
}) {
  const simRef = useSim();
  useFrame((_, delta) => {
    stepSim(simRef.current, store, Math.min(delta, 1 / 20), reduced);
  }, -1);
  return null;
}

function BlockView({ block }: { block: Block }) {
  const store = useExperienceStore();
  const reduced = usePrefersReducedMotion();
  const streetFt = store.briefing.elevation.streetFt;
  const simRef = useRef<Sim>(createSim(streetFt));
  const registry = useCalloutRegistry();

  const bs = useMemo<BlockSim>(() => {
    let landMin = Infinity;
    for (let i = 0; i < block.land.length; i++)
      if (block.land[i]) landMin = Math.min(landMin, block.ft[i]);
    return {
      flood: { x: 0, v: 0, init: false },
      landMinFt: Number.isFinite(landMin) ? landMin : streetFt,
      hasShore: block.shore.length > 0,
    };
  }, [block, streetFt]);

  const anchors = useMemo<CalloutAnchor[]>(() => {
    const h = block.handle;
    const bp = block.bayPoint ?? {
      x: -block.extent * 0.7,
      z: block.extent * 0.7,
    };
    const home = block.home?.top;
    return [
      {
        id: "water",
        side: "left",
        locate: (out: THREE.Vector3) => {
          out.set(bp.x, yOf(simRef.current.level.x), bp.z);
          return true;
        },
      },
      {
        id: "street",
        side: "right",
        locate: (out: THREE.Vector3) => {
          if (home) out.copy(home);
          else out.set(0, yOf(block.groundAt(0, 0)), 0);
          return true;
        },
      },
      {
        id: "wall",
        side: "right",
        locate: (out: THREE.Vector3) => {
          if (!h || !simRef.current.hasWall) return false;
          out.set(h.x, yOf(simRef.current.wall.x), h.z);
          return true;
        },
      },
    ];
  }, [block]);

  return (
    <div
      className="relative h-full w-full bg-black"
      role="img"
      aria-label="3D model of the real block around your address, showing the water level against the seawall and your street"
    >
      <Canvas
        dpr={[1, 2]}
        shadows
        flat
        camera={{ position: [300, 300, 400], fov: 34, near: 1, far: 5000 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <SimContext.Provider value={simRef}>
          <FrameDriver store={store} reduced={reduced} />
          <FloodDriver bs={bs} />
          <Lights block={block} />
          <Stars />
          <Floor />
          <Ground block={block} />
          <Buildings block={block} />
          <Seawall block={block} store={store} />
          <Water block={block} bs={bs} layer={0} />
          <Water block={block} bs={bs} layer={1} />
          <Rig block={block} reduced={reduced} targetY={yOf(streetFt) * 0.4} />
          <CalloutProjector anchors={anchors} registry={registry} />
        </SimContext.Provider>
      </Canvas>
      <BlockCallouts store={store} registry={registry} />
      <p className="pointer-events-none absolute right-3 bottom-2 text-[9px] tracking-wide text-ash/80 sm:text-[10px]">
        Buildings © OpenStreetMap contributors · Ground USGS 3DEP
      </p>
    </div>
  );
}

const selectStatus = (s: ExperienceState, store: ExperienceStore) => {
  const st = store.status(s);
  return `${st.state}|${st.label}|${st.levelFt.toFixed(1)}`;
};
const selectWall = (s: ExperienceState) => s.wallFt;

/** The DOM labels. Re-renders only when the rounded text changes, never the canvas. */
function BlockCallouts({
  store,
  registry,
}: {
  store: ExperienceStore;
  registry: React.RefObject<CalloutRegistry>;
}) {
  const status = useExperience(selectStatus);
  const wall = useExperience(selectWall);
  const [state, label, levelText] = status.split("|");
  const streetFt = store.briefing.elevation.streetFt;
  const original = store.briefing.seawall.heightFt;
  const whatIf =
    wall !== null && (original === null || Math.abs(wall - original) > 0.05);
  const hot = state === "over-wall";

  return (
    <CalloutLayer
      registry={registry}
      callouts={[
        {
          id: "water",
          tone: hot ? "hot" : "default",
          content: (
            <span className="flex flex-col gap-1">
              <span>{label}</span>
              <span className="opacity-60">Water {levelText} ft NAVD88</span>
            </span>
          ),
        },
        {
          id: "street",
          content: <span>Your street {streetFt.toFixed(1)} ft</span>,
        },
        {
          id: "wall",
          tone: hot ? "hot" : "default",
          content: (
            <span className="flex flex-col gap-1">
              <span>
                {wall === null
                  ? "Seawall"
                  : whatIf
                    ? `What-if wall ${wall.toFixed(1)} ft`
                    : `Seawall ~${wall.toFixed(1)} ft (approx.)`}
              </span>
              <span className="opacity-60">Drag the top to change</span>
            </span>
          ),
        },
      ]}
    />
  );
}
