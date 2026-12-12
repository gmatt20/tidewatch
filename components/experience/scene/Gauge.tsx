"use client";

import { useCallback, useMemo, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import type { ExperienceState, ExperienceStore } from "../store";
import { COLORS, LAYOUT, yFt } from "./constants";
import { useSim, type Sim } from "./sim";
import { dashFragment, worldVertex } from "./shaders";

const STAFF_MIN_FT = -6;
const STAFF_MAX_FT = 14;
const STAFF_X = -1.3;
const STAFF_Z = 16.2;
const FRONT_Z = LAYOUT.z1 + 0.6;

/** Subscribe to a primitive slice of the store (re-renders only when it changes). */
function useStoreValue<T>(store: ExperienceStore, select: (s: ExperienceState, store: ExperienceStore) => T): T {
  const get = useCallback(() => select(store.getState(), store), [store, select]);
  return useSyncExternalStore(store.subscribe, get, get);
}

const labelFont: CSSProperties = {
  fontFamily: "var(--font-display), ui-sans-serif, system-ui, sans-serif",
  letterSpacing: "0.15em",
  textTransform: "uppercase",
};

/** Hairline-framed label. Anchored by its bottom-center (or left-center) to the 3D point. */
function Tag({ children, align = "above", accent }: { children: ReactNode; align?: "above" | "right"; accent?: string }) {
  const transform = align === "above" ? "translate(-50%, calc(-100% - 10px))" : "translate(12px, -50%)";
  return (
    <div style={{ transform, pointerEvents: "none" }} className="relative select-none whitespace-nowrap">
      <div
        style={labelFont}
        className="flex items-center gap-2 border border-white/90 bg-black/55 px-2.5 py-1.5 text-[11px] leading-none text-white sm:text-[12px]"
      >
        {accent && <span aria-hidden className="inline-block h-1.5 w-1.5" style={{ background: accent }} />}
        {children}
      </div>
      {align === "above" ? (
        <span aria-hidden className="absolute left-1/2 top-full h-[10px] w-px bg-white/80" />
      ) : (
        <span aria-hidden className="absolute right-full top-1/2 h-px w-[12px] bg-white/80" />
      )}
    </div>
  );
}

function SubLine({ children }: { children: ReactNode }) {
  return <span className="text-white/60">{children}</span>;
}

/** Follows a height from the sim every frame without re-rendering. */
function Follow({ x, z, ft, children }: { x: number; z: number; ft: (s: Sim) => number | null; children: ReactNode }) {
  const simRef = useSim();
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const v = ft(simRef.current);
    g.visible = v !== null;
    if (v !== null) g.position.set(x, yFt(v), z);
  });
  return <group ref={ref}>{children}</group>;
}

const selectStatus = (s: ExperienceState, store: ExperienceStore) => {
  const st = store.status(s);
  return `${st.state}|${st.label}|${st.levelFt.toFixed(1)}`;
};
const selectWall = (s: ExperienceState) => s.wallFt;

const waterFt = (s: Sim) => s.level.x;
const wallFt = (s: Sim) => (s.hasWall ? s.wall.x : null);

/** Floating labels for the water line, the street and the wall. */
export function Labels({ store }: { store: ExperienceStore }) {
  const status = useStoreValue(store, selectStatus);
  const wall = useStoreValue(store, selectWall);
  const [state, label, levelText] = status.split("|");
  const streetFt = store.briefing.elevation.streetFt;
  const originalWall = store.briefing.seawall.heightFt;
  const isWhatIf = wall !== null && originalWall !== null && Math.abs(wall - originalWall) > 0.05;

  const accent = state === "over-wall" ? COLORS.wallHot : state === "above-street" ? "#ffb15c" : COLORS.waterGlow;
  const html = { pointerEvents: "none" as const, zIndexRange: [20, 0] };

  return (
    <group>
      <Follow x={LAYOUT.bayX0 + 7} z={FRONT_Z} ft={waterFt}>
        <Html {...html}>
          <Tag accent={accent}>
            <span className="flex flex-col gap-1">
              <span>{label}</span>
              <SubLine>Water {levelText} ft NAVD88</SubLine>
            </span>
          </Tag>
        </Html>
      </Follow>

      <group position={[(LAYOUT.walkX1 + LAYOUT.streetX1) / 2 + 4, yFt(streetFt), FRONT_Z]}>
        <Html {...html}>
          <Tag>Your street {streetFt.toFixed(1)} ft</Tag>
        </Html>
      </group>

      {wall !== null && (
        <Follow x={LAYOUT.wallX1} z={FRONT_Z} ft={wallFt}>
          <Html {...html}>
            <Tag align="right" accent={state === "over-wall" ? COLORS.wallHot : undefined}>
              <span className="flex flex-col gap-1">
                <span>{isWhatIf ? `What-if wall ${wall.toFixed(1)} ft` : `Seawall ~${wall.toFixed(1)} ft (approx.)`}</span>
                <SubLine>Drag the top to change</SubLine>
              </span>
            </Tag>
          </Html>
        </Follow>
      )}
    </group>
  );
}

/** A tide staff with ft NAVD88 marks, standing in the water at the wall. */
export function TideStaff() {
  const texture = useMemo(() => {
    const pxPerFt = 64;
    const span = STAFF_MAX_FT - STAFF_MIN_FT;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = span * pxPerFt;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(0,0,0,0.78)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#ffffff";
      ctx.font = "500 26px ui-sans-serif, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      for (let tenth = 0; tenth <= span * 10; tenth += 5) {
        const ft = STAFF_MIN_FT + tenth / 10;
        const y = canvas.height - (ft - STAFF_MIN_FT) * pxPerFt;
        const major = tenth % 10 === 0;
        ctx.fillRect(0, y - (major ? 1.5 : 1), major ? 46 : 24, major ? 3 : 2);
        if (major) ctx.fillText(String(ft), 56, y);
      }
      ctx.fillRect(0, 0, 2, canvas.height);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, []);

  const height = yFt(STAFF_MAX_FT) - yFt(STAFF_MIN_FT);
  return (
    <group position={[STAFF_X, (yFt(STAFF_MAX_FT) + yFt(STAFF_MIN_FT)) / 2, STAFF_Z]}>
      <mesh position={[0, 0, -0.2]}>
        <boxGeometry args={[1.9, height + 0.4, 0.3]} />
        <meshStandardMaterial color="#0b0b10" roughness={0.6} />
      </mesh>
      <mesh>
        <planeGeometry args={[1.8, height]} />
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

function DashedLine({
  x0,
  x1,
  z,
  ft,
  color,
  opacity,
}: {
  x0: number;
  x1: number;
  z: number;
  ft: (s: Sim) => number | null;
  color: string;
  opacity: number;
}) {
  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uDashes: { value: (x1 - x0) / 1.2 },
    }),
    [color, opacity, x0, x1],
  );
  return (
    <Follow x={(x0 + x1) / 2} z={z} ft={ft}>
      <mesh renderOrder={5}>
        <planeGeometry args={[x1 - x0, 0.14]} />
        <shaderMaterial
          vertexShader={worldVertex}
          fragmentShader={dashFragment}
          uniforms={uniforms}
          transparent
          depthWrite={false}
        />
      </mesh>
    </Follow>
  );
}

/** Dashed lines across the bay's cut face at street level and at the wall top. */
export function LevelLines({ streetFt }: { streetFt: number }) {
  const street = useCallback(() => streetFt, [streetFt]);
  return (
    <group>
      <DashedLine x0={LAYOUT.bayX0} x1={LAYOUT.wallX0} z={LAYOUT.z1 + 0.05} ft={street} color="#ffffff" opacity={0.7} />
      <DashedLine x0={LAYOUT.bayX0} x1={LAYOUT.wallX0} z={LAYOUT.z1 + 0.06} ft={wallFt} color={COLORS.wallHot} opacity={0.6} />
    </group>
  );
}
