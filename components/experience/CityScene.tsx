"use client";

/**
 * Newport Bay as a floating field of light columns, one per terrain cell, built
 * from real USGS ground heights (public/terrain/newport.json). The water sheet
 * rises and falls with the store's tide, and ground that sits below the water
 * line glows red: those blocks stay dry only because of seawalls and pumps.
 */
import { Html, MeshReflectorMaterial, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useExperienceStore } from "./store";

type Terrain = {
  bbox: { west: number; east: number; south: number; north: number };
  cols: number;
  rows: number;
  elevFt: (number | null)[];
};

export type CityMarker = { id: string; lat: number; lon: number; label: string };

/** World units per terrain cell. */
const CELL = 0.1;
/** Lowest seabed we draw, so channels don't become wells. */
const FLOOR_FT = -12;
/** Below this the cell is bay or ocean at mean water (MSL is about 2.6 ft NAVD88 here). */
const SEA_FT = 2.6;

/**
 * Feet NAVD88 to world height. Steep in the flood band so a foot of tide reads
 * clearly, gentle above it so the bluffs don't tower over everything.
 */
export const heightOf = (ft: number) => {
  const f = Math.max(FLOOR_FT, ft) - FLOOR_FT;
  const band = 20 - FLOOR_FT;
  return f <= band ? f * 0.035 : band * 0.035 + (f - band) * 0.006;
};

const COLOR = {
  seabed: new THREE.Color("#0b1d3a"),
  land: new THREE.Color("#d9d9de"),
  landLow: new THREE.Color("#6b6b74"),
  flood: new THREE.Color("#ff4d4d").multiplyScalar(2.2),
};

const toWorld = (t: Terrain, lat: number, lon: number): [number, number] => [
  ((lon - t.bbox.west) / (t.bbox.east - t.bbox.west) - 0.5) * t.cols * CELL,
  ((t.bbox.north - lat) / (t.bbox.north - t.bbox.south) - 0.5) * t.rows * CELL,
];

function Columns({ terrain }: { terrain: Terrain }) {
  const store = useExperienceStore();
  const mesh = useRef<THREE.InstancedMesh>(null);
  const lastLevel = useRef<number | null>(null);
  const count = terrain.cols * terrain.rows;
  const elev = useMemo(() => terrain.elevFt.map((v) => v ?? FLOOR_FT), [terrain]);

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let r = 0; r < terrain.rows; r++) {
      for (let c = 0; c < terrain.cols; c++) {
        const i = r * terrain.cols + c;
        const h = Math.max(0.01, heightOf(elev[i]));
        o.position.set((c - terrain.cols / 2 + 0.5) * CELL, h / 2, (r - terrain.rows / 2 + 0.5) * CELL);
        o.scale.set(CELL * 0.92, h, CELL * 0.92);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, COLOR.seabed);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    lastLevel.current = null;
  }, [terrain, elev]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const level = store.levelAt(store.getState().tMs);
    if (lastLevel.current !== null && Math.abs(level - lastLevel.current) < 0.03) return;
    lastLevel.current = level;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const ft = elev[i];
      if (ft < SEA_FT) c.copy(COLOR.seabed);
      else if (ft < level) c.copy(COLOR.flood);
      else c.lerpColors(COLOR.landLow, COLOR.land, Math.min(1, (ft - SEA_FT) / 60));
      m.setColorAt(i, c);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry />
      <meshStandardMaterial roughness={0.55} metalness={0.1} toneMapped={false} />
    </instancedMesh>
  );
}

function Water({ terrain }: { terrain: Terrain }) {
  const store = useExperienceStore();
  const ref = useRef<THREE.Mesh>(null);
  const shown = useRef<number | null>(null);
  const w = terrain.cols * CELL;
  const d = terrain.rows * CELL;

  useFrame((state, dt) => {
    const target = heightOf(store.levelAt(store.getState().tMs));
    shown.current = shown.current === null ? target : THREE.MathUtils.damp(shown.current, target, 6, dt);
    if (ref.current) {
      ref.current.position.y = shown.current + Math.sin(state.clock.elapsedTime * 0.8) * 0.004;
    }
  });

  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial
        color="#7dd3fc"
        emissive="#4f7bff"
        emissiveIntensity={0.9}
        transparent
        opacity={0.42}
        roughness={0.15}
        metalness={0.2}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

function Beacon({ position, label, primary }: { position: [number, number, number]; label: string; primary: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ref.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.15;
      ref.current.scale.set(s, 1, s);
    }
  });
  const height = primary ? 2.6 : 1.4;
  return (
    <group position={position}>
      <mesh ref={ref} position-y={height / 2}>
        <cylinderGeometry args={[primary ? 0.025 : 0.012, primary ? 0.025 : 0.012, height, 12]} />
        <meshBasicMaterial color={primary ? "#ffffff" : "#cfcfcf"} transparent opacity={primary ? 0.9 : 0.5} toneMapped={false} />
      </mesh>
      <Html position={[0, height + 0.15, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
        <span
          className={`block border px-2.5 py-1.5 font-display text-[10px] whitespace-nowrap uppercase tracking-[0.18em] ${
            primary ? "border-mist bg-void/70 text-mist" : "border-mist/30 bg-void/50 text-ash"
          }`}
        >
          {label}
        </span>
      </Html>
    </group>
  );
}

/** Eases the orbit target and camera distance toward the focused marker. */
function CameraRig({ focus }: { focus: [number, number, number] | null }) {
  const goal = useMemo(() => new THREE.Vector3(...(focus ?? [0, 0, 0])), [focus]);
  const settled = useRef(false);

  useEffect(() => {
    settled.current = false;
  }, [focus]);

  useFrame((state, dt) => {
    const controls = state.controls as OrbitControlsImpl | null;
    const camera = state.camera;
    if (!controls || settled.current) return;
    const target = controls.target;
    const before = target.clone();
    target.x = THREE.MathUtils.damp(target.x, goal.x, 2.5, dt);
    target.y = THREE.MathUtils.damp(target.y, goal.y, 2.5, dt);
    target.z = THREE.MathUtils.damp(target.z, goal.z, 2.5, dt);
    camera.position.add(target.clone().sub(before));
    const want = focus ? 7 : 15;
    const offset = camera.position.clone().sub(target);
    const dist = THREE.MathUtils.damp(offset.length(), want, 2, dt);
    camera.position.copy(target).add(offset.setLength(dist));
    controls.update();
    if (target.distanceTo(goal) < 0.01 && Math.abs(dist - want) < 0.02) settled.current = true;
  });
  return null;
}

function Scene({ terrain, markers, focusId }: { terrain: Terrain; markers: CityMarker[]; focusId: string | null }) {
  const reducedMotion = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const [interacting, setInteracting] = useState(false);
  const w = terrain.cols * CELL;
  const d = terrain.rows * CELL;

  const placed = markers.map((m) => {
    const [x, z] = toWorld(terrain, m.lat, m.lon);
    const c = Math.round(x / CELL + terrain.cols / 2 - 0.5);
    const r = Math.round(z / CELL + terrain.rows / 2 - 0.5);
    const ft = terrain.elevFt[r * terrain.cols + c] ?? 0;
    return { ...m, position: [x, heightOf(ft), z] as [number, number, number] };
  });
  const focus = placed.find((m) => m.id === focusId)?.position ?? null;

  return (
    <>
      <color attach="background" args={["#000000"]} />
      <fog attach="fog" args={["#000000", 14, 34]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[-6, 10, 6]} intensity={1.4} color="#dfe8ff" />
      <pointLight position={[0, 3, 0]} intensity={8} distance={14} color="#7dd3fc" />
      <Stars radius={60} depth={30} count={1500} factor={2} fade speed={0.4} />

      <group>
        <Columns terrain={terrain} />
        <Water terrain={terrain} />
        {placed.map((m) => (
          <Beacon key={m.id} position={m.position} label={m.label} primary={m.id === focusId} />
        ))}
        {/* Slab edge, so the diorama reads as a floating object. */}
        <mesh position-y={-0.08}>
          <boxGeometry args={[w + 0.2, 0.16, d + 0.2]} />
          <meshStandardMaterial color="#0a0a0c" roughness={0.9} />
        </mesh>
      </group>

      <mesh rotation-x={-Math.PI / 2} position-y={-1.2}>
        <planeGeometry args={[120, 120]} />
        <MeshReflectorMaterial
          resolution={512}
          blur={[400, 120]}
          mixBlur={1}
          mixStrength={6}
          mirror={0.6}
          depthScale={0.6}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.2}
          color="#050505"
          metalness={0.6}
          roughness={0.9}
        />
      </mesh>

      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={3}
        maxDistance={22}
        minPolarAngle={0.35}
        maxPolarAngle={1.25}
        autoRotate={!reducedMotion && !interacting && !focusId}
        autoRotateSpeed={0.35}
        onStart={() => setInteracting(true)}
      />
      <CameraRig focus={focus} />
    </>
  );
}

/** Loads the terrain grid and renders the city. Fills its parent. */
export default function CityScene({ markers, focusId }: { markers: CityMarker[]; focusId: string | null }) {
  const [terrain, setTerrain] = useState<Terrain | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/terrain/newport.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((t: Terrain) => live && setTerrain(t))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) return null;

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [-4, 7, 12], fov: 38, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      {terrain && <Scene terrain={terrain} markers={markers} focusId={focusId} />}
    </Canvas>
  );
}
