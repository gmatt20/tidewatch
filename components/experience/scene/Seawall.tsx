"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import * as THREE from "three";
import type { ExperienceStore } from "../store";
import {
  COLORS,
  LAYOUT,
  ROOT_OFFSET,
  WALL_MAX_ABOVE_STREET,
  WALL_MIN_BELOW_STREET,
  ftY,
  yFt,
} from "./constants";
import { useSim } from "./sim";

const DEPTH = LAYOUT.z1 - LAYOUT.z0;
const X_MID = (LAYOUT.wallX0 + LAYOUT.wallX1) / 2;
const Z_MID = (LAYOUT.z0 + LAYOUT.z1) / 2;

const concrete = new THREE.Color(COLORS.concrete);
const hot = new THREE.Color(COLORS.wallHot);
const handleIdle = new THREE.Color(COLORS.hairline);
const handleHot = new THREE.Color("#ffffff");

const plane = new THREE.Plane();
const hit = new THREE.Vector3();
const normal = new THREE.Vector3();

/**
 * The seawall. Turns hot red while the water is over it. Its top handle can be
 * dragged up and down to try a different wall height (writes store.wallFt).
 */
export function Seawall({ store }: { store: ExperienceStore }) {
  const simRef = useSim();
  const get = useThree((s) => s.get);
  const group = useRef<THREE.Group>(null);
  const wall = useRef<THREE.Mesh>(null);
  const wallMat = useRef<THREE.MeshStandardMaterial>(null);
  const handle = useRef<THREE.Group>(null);
  const handleMat = useRef<THREE.MeshStandardMaterial>(null);
  const hovered = useRef(false);
  const drag = useRef<{ startPointerFt: number; startWallFt: number } | null>(null);

  const wallGeo = useMemo(() => {
    const g = new THREE.BoxGeometry(LAYOUT.wallX1 - LAYOUT.wallX0, 1, DEPTH);
    g.translate(0, 0.5, 0);
    return g;
  }, []);

  const streetFt = store.briefing.elevation.streetFt;
  const minFt = streetFt - WALL_MIN_BELOW_STREET;
  const maxFt = streetFt + WALL_MAX_ABOVE_STREET;

  /** Pointer height in ft NAVD88 on a vertical plane through the wall, facing the camera. */
  const pointerFt = (e: ThreeEvent<PointerEvent>): number | null => {
    const cam = e.camera.position;
    normal.set(cam.x - (X_MID + ROOT_OFFSET[0]), 0, cam.z - (Z_MID + ROOT_OFFSET[2]));
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    hit.set(X_MID + ROOT_OFFSET[0], 0, Z_MID + ROOT_OFFSET[2]);
    plane.setFromNormalAndCoplanarPoint(normal, hit);
    if (!e.ray.intersectPlane(plane, hit)) return null;
    return ftY(hit.y - ROOT_OFFSET[1]);
  };

  const setCursor = (c: string) => {
    get().gl.domElement.style.cursor = c;
  };

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    const s = store.getState();
    if (s.wallFt === null) return;
    e.stopPropagation();
    const ft = pointerFt(e);
    if (ft === null) return;
    (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
    drag.current = { startPointerFt: ft, startWallFt: s.wallFt };
    simRef.current.dragging = true;
    simRef.current.lastInteraction = simRef.current.time;
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = false;
    setCursor("grabbing");
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const ft = pointerFt(e);
    if (ft === null) return;
    const next = Math.min(maxFt, Math.max(minFt, d.startWallFt + (ft - d.startPointerFt)));
    store.set({ wallFt: Math.round(next * 10) / 10 });
    simRef.current.lastInteraction = simRef.current.time;
  };

  const endDrag = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    drag.current = null;
    simRef.current.dragging = false;
    simRef.current.lastInteraction = simRef.current.time;
    (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = true;
    setCursor(hovered.current ? "grab" : "");
  };

  useFrame(() => {
    const s = simRef.current;
    const g = group.current;
    if (!g || !wall.current || !wallMat.current || !handle.current || !handleMat.current) return;
    g.visible = s.hasWall;
    if (!s.hasWall) return;

    const top = yFt(s.wall.x);
    const base = yFt(LAYOUT.baseFt);
    wall.current.scale.y = top - base;
    handle.current.position.y = top;

    const over = s.overWall;
    const pulse = s.reduced ? 0.75 : 0.55 + 0.45 * Math.sin(s.time * 5);
    wallMat.current.color.copy(concrete).lerp(hot, over);
    wallMat.current.emissiveIntensity = over * (0.6 + 1.2 * pulse);

    const active = drag.current ? 1 : hovered.current ? 0.7 : 0;
    const breathe = s.reduced ? 0 : 0.15 * (0.5 + 0.5 * Math.sin(s.time * 2.2));
    handleMat.current.emissive.copy(handleIdle).lerp(handleHot, active);
    handleMat.current.emissiveIntensity = 0.35 + breathe + active * 1.4;
    handle.current.scale.setScalar(1 + active * 0.15);
  });

  return (
    <group ref={group}>
      <mesh ref={wall} geometry={wallGeo} position={[X_MID, yFt(LAYOUT.baseFt), Z_MID]} castShadow receiveShadow>
        <meshStandardMaterial
          ref={wallMat}
          color={COLORS.concrete}
          roughness={0.75}
          flatShading
          emissive={COLORS.wallHotEmissive}
          emissiveIntensity={0}
        />
        <Edges color={COLORS.hairline} transparent opacity={0.45} lineWidth={1} />
      </mesh>

      {/* Drag handle along the top of the wall */}
      <group ref={handle} position={[X_MID, 0, Z_MID]}>
        <mesh position={[0, 0.45, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.42, DEPTH - 2, 4, 10]} />
          <meshStandardMaterial
            ref={handleMat}
            color="#1a1a24"
            emissive={COLORS.hairline}
            emissiveIntensity={0.4}
            roughness={0.4}
          />
        </mesh>
        {/* Generous invisible hit area, easier to grab on touch screens */}
        <mesh
          position={[0, 0.5, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            hovered.current = true;
            if (!drag.current) setCursor("grab");
          }}
          onPointerOut={() => {
            hovered.current = false;
            if (!drag.current) setCursor("");
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          <boxGeometry args={[5, 3.2, DEPTH + 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
