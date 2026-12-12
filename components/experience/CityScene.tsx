"use client";

/**
 * Newport Bay as a floating field of light columns, one per terrain cell, built
 * from real USGS ground heights (public/terrain/newport.json). The water sheet
 * rises and falls with the store's tide, and ground that sits below the water
 * line glows red: those blocks stay dry only because of seawalls and pumps.
 */
import { MeshReflectorMaterial, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  CalloutLayer,
  CalloutProjector,
  useCalloutRegistry,
  type Callout,
  type CalloutAnchor,
  type CalloutRegistry,
} from "./callouts";
import { useExperienceStore } from "./store";

type Terrain = {
  bbox: { west: number; east: number; south: number; north: number };
  cols: number;
  rows: number;
  elevFt: (number | null)[];
};

export type CityMarker = {
  id: string;
  lat: number;
  lon: number;
  label: string;
};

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
  return f <= band ? f * 0.035 : band * 0.035 + (f - band) * 0.0025;
};

const COLOR = {
  seabed: new THREE.Color("#0b1d3a"),
  land: new THREE.Color("#2b2b32"),
  landLow: new THREE.Color("#141418"),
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
  const elev = useMemo(
    () => terrain.elevFt.map((v) => v ?? FLOOR_FT),
    [terrain],
  );

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let r = 0; r < terrain.rows; r++) {
      for (let c = 0; c < terrain.cols; c++) {
        const i = r * terrain.cols + c;
        const h = Math.max(0.01, heightOf(elev[i]));
        o.position.set(
          (c - terrain.cols / 2 + 0.5) * CELL,
          h / 2,
          (r - terrain.rows / 2 + 0.5) * CELL,
        );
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
    if (
      lastLevel.current !== null &&
      Math.abs(level - lastLevel.current) < 0.03
    )
      return;
    lastLevel.current = level;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const ft = elev[i];
      if (ft < SEA_FT) c.copy(COLOR.seabed);
      else if (ft < level) c.copy(COLOR.flood);
      else
        c.lerpColors(
          COLOR.landLow,
          COLOR.land,
          Math.min(1, (ft - SEA_FT) / 60),
        );
      m.setColorAt(i, c);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, count]}
      frustumCulled={false}
    >
      <boxGeometry />
      <meshStandardMaterial
        roughness={0.55}
        metalness={0.1}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/** World units per foot of building height. Gentle, so houses read as texture. */
const BUILDING_K = 0.005;
/** Bright so buildings read as white models on the dark terrain base. */
const BUILDING = new THREE.Color("#ffffff").multiplyScalar(1.5);

type BuildingBoxes = { stride: number; boxes: number[] };

/** Real OpenStreetMap footprints as oriented boxes standing on the terrain. */
function Buildings({ terrain, data }: { terrain: Terrain; data: BuildingBoxes }) {
  const store = useExperienceStore();
  const mesh = useRef<THREE.InstancedMesh>(null);
  const lastLevel = useRef<number | null>(null);
  const count = data.boxes.length / data.stride;

  const groundFt = useMemo(() => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const c = Math.min(terrain.cols - 1, Math.max(0, Math.floor(data.boxes[i * data.stride])));
      const r = Math.min(terrain.rows - 1, Math.max(0, Math.floor(data.boxes[i * data.stride + 1])));
      out[i] = terrain.elevFt[r * terrain.cols + c] ?? FLOOR_FT;
    }
    return out;
  }, [terrain, data, count]);

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const [cx, cy, w, d, a, hFt] = data.boxes.slice(i * data.stride, i * data.stride + 6);
      const h = Math.max(0.02, hFt * BUILDING_K);
      o.position.set((cx - terrain.cols / 2) * CELL, heightOf(groundFt[i]) + h / 2, (cy - terrain.rows / 2) * CELL);
      o.rotation.set(0, -a, 0);
      o.scale.set(Math.max(w * CELL, 0.012), h, Math.max(d * CELL, 0.012));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, BUILDING);
    }
    m.instanceMatrix.needsUpdate = true;
    lastLevel.current = null;
  }, [terrain, data, count, groundFt]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const level = store.levelAt(store.getState().tMs);
    if (lastLevel.current !== null && Math.abs(level - lastLevel.current) < 0.03) return;
    lastLevel.current = level;
    for (let i = 0; i < count; i++) {
      m.setColorAt(i, groundFt[i] >= SEA_FT && groundFt[i] < level ? COLOR.flood : BUILDING);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry />
      <meshStandardMaterial roughness={0.7} metalness={0} toneMapped={false} />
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
    shown.current =
      shown.current === null
        ? target
        : THREE.MathUtils.damp(shown.current, target, 6, dt);
    if (ref.current) {
      ref.current.position.y =
        shown.current + Math.sin(state.clock.elapsedTime * 0.8) * 0.004;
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

function Beacon({
  position,
  primary,
}: {
  position: [number, number, number];
  primary: boolean;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ref.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.15;
      ref.current.scale.set(s, 1, s);
    }
  });
  const height = beaconHeight(primary);
  return (
    <group position={position}>
      <mesh ref={ref} position-y={height / 2}>
        <cylinderGeometry
          args={[primary ? 0.025 : 0.012, primary ? 0.025 : 0.012, height, 12]}
        />
        <meshBasicMaterial
          color={primary ? "#ffffff" : "#cfcfcf"}
          transparent
          opacity={primary ? 0.9 : 0.5}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

const beaconHeight = (primary: boolean) => (primary ? 2.6 : 1.4);

type Placed = CityMarker & { position: [number, number, number] };

const place = (terrain: Terrain, markers: CityMarker[]): Placed[] =>
  markers.map((m) => {
    const [x, z] = toWorld(terrain, m.lat, m.lon);
    const c = Math.round(x / CELL + terrain.cols / 2 - 0.5);
    const r = Math.round(z / CELL + terrain.rows / 2 - 0.5);
    const ft = terrain.elevFt[r * terrain.cols + c] ?? 0;
    return { ...m, position: [x, heightOf(ft), z] };
  });

/** Landing framing: close enough that the city fills the screen edge to edge. */
const LOCKED_CAMERA: [number, number, number] = [-1.2, 8.6, 8.2];
const LOCKED_TARGET: [number, number, number] = [0.2, 0, 0.9];

/** Eases the orbit target and camera distance toward the focused marker. */
function CameraRig({ focus }: { focus: [number, number, number] | null }) {
  const goal = useMemo(
    () => new THREE.Vector3(...(focus ?? [0, 0, 0])),
    [focus],
  );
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
    const want = focus ? 8 : 24;
    const offset = camera.position.clone().sub(target);
    const dist = THREE.MathUtils.damp(offset.length(), want, 2, dt);
    camera.position.copy(target).add(offset.setLength(dist));
    controls.update();
    if (target.distanceTo(goal) < 0.01 && Math.abs(dist - want) < 0.02)
      settled.current = true;
  });
  return null;
}

function Scene({
  terrain,
  buildings,
  placed,
  focusId,
  registry,
  locked,
}: {
  terrain: Terrain;
  buildings: BuildingBoxes | null;
  placed: Placed[];
  focusId: string | null;
  registry: RefObject<CalloutRegistry>;
  locked: boolean;
}) {
  const w = terrain.cols * CELL;
  const d = terrain.rows * CELL;

  const focus = placed.find((m) => m.id === focusId)?.position ?? null;
  const anchors = useMemo<CalloutAnchor[]>(
    () =>
      placed.map((m) => ({
        id: m.id,
        side: "above",
        locate: (out) => {
          out.set(
            m.position[0],
            m.position[1] + beaconHeight(m.id === focusId) + 0.1,
            m.position[2],
          );
          return true;
        },
      })),
    [placed, focusId],
  );

  return (
    <>
      <color attach="background" args={["#000000"]} />
      <fog attach="fog" args={["#000000", 22, 55]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        position={[-6, 10, 6]}
        intensity={1.4}
        color="#dfe8ff"
      />
      <pointLight
        position={[0, 3, 0]}
        intensity={8}
        distance={14}
        color="#7dd3fc"
      />
      <Stars radius={60} depth={30} count={1500} factor={2} fade speed={0.4} />

      <group>
        <Columns terrain={terrain} />
        {buildings && <Buildings terrain={terrain} data={buildings} />}
        <Water terrain={terrain} />
        {placed.map((m) => (
          <Beacon key={m.id} position={m.position} primary={m.id === focusId} />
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
        enabled={!locked}
        target={locked ? LOCKED_TARGET : undefined}
        enablePan={false}
        minDistance={3}
        maxDistance={40}
        minPolarAngle={0.35}
        maxPolarAngle={1.25}
      />
      {!locked && <CameraRig focus={focus} />}
      <CalloutProjector anchors={anchors} registry={registry} />
    </>
  );
}

/** Loads the terrain grid and renders the city. Fills its parent. */
export default function CityScene({
  markers,
  focusId,
  locked = false,
}: {
  markers: CityMarker[];
  focusId: string | null;
  /** Fixed camera: no orbiting and no flying to the focused marker. */
  locked?: boolean;
}) {
  const [terrain, setTerrain] = useState<Terrain | null>(null);
  const [buildings, setBuildings] = useState<BuildingBoxes | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    // Buildings are optional; the city still works without them.
    fetch("/terrain/buildings.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: BuildingBoxes | null) => live && b && setBuildings(b))
      .catch(() => {});
    fetch("/terrain/newport.json")
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(String(r.status))),
      )
      .then((t: Terrain) => live && setTerrain(t))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const registry = useCalloutRegistry();
  const placed = useMemo(
    () => (terrain ? place(terrain, markers) : []),
    [terrain, markers],
  );
  const callouts = useMemo<Callout[]>(
    () =>
      placed.map((m) => ({
        id: m.id,
        content: m.label,
        tone: m.id === focusId ? "default" : "muted",
      })),
    [placed, focusId],
  );

  if (failed) return null;

  return (
    <div className="relative h-full w-full">
      <Canvas
        dpr={[1, 2]}
        camera={{ position: locked ? LOCKED_CAMERA : [-6, 16, 20], fov: 38, near: 0.1, far: 200 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        {terrain && (
          <Scene
            terrain={terrain}
            buildings={buildings}
            placed={placed}
            focusId={focusId}
            registry={registry}
            locked={locked}
          />
        )}
      </Canvas>
      {/* The landing keeps its pins as light beams only, so labels never cover the headline. */}
      <CalloutLayer callouts={locked ? [] : callouts} registry={registry} />
    </div>
  );
}
