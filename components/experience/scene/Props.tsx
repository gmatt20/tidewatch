"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { COLORS, LAYOUT, PROP_SCALE, yFt } from "./constants";
import { useSim } from "./sim";

/** Props are modeled in real feet and scaled uniformly by PROP_SCALE. */

function useWindowMaterial() {
  const simRef = useSim();
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: COLORS.windowDark,
        emissive: new THREE.Color(COLORS.windowGlow),
        emissiveIntensity: 1,
        roughness: 0.3,
      }),
    [],
  );
  const matRef = useRef(mat);
  useFrame(() => {
    const s = simRef.current;
    const flicker = s.reduced ? 0 : 0.04 * Math.sin(s.time * 7.3) * Math.sin(s.time * 3.1);
    matRef.current.emissiveIntensity = s.windowGlow * 1.6 + flicker;
  });
  return mat;
}

function Cottage({ position }: { position: [number, number, number] }) {
  const simRef = useSim();
  const windowMat = useWindowMaterial();
  const porch = useRef<THREE.PointLight>(null);

  const W = 11; // x
  const H = 8; // wall height
  const D = 12; // z
  const roofGeo = useMemo(() => {
    const shape = new THREE.Shape();
    const over = 0.9;
    shape.moveTo(-W / 2 - over, 0);
    shape.lineTo(W / 2 + over, 0);
    shape.lineTo(0, 4.6);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: D + 1.4, bevelEnabled: false });
    g.translate(0, 0, -(D + 1.4) / 2);
    return g;
  }, []);

  useFrame(() => {
    if (porch.current) porch.current.intensity = simRef.current.windowGlow * 26;
  });

  const windows: { p: [number, number, number]; r?: number; s?: [number, number, number] }[] = [
    // front (+z)
    { p: [-3, 4.4, D / 2 + 0.06], s: [2.2, 2.4, 0.15] },
    { p: [3.2, 4.4, D / 2 + 0.06], s: [2.2, 2.4, 0.15] },
    // street side (-x)
    { p: [-W / 2 - 0.06, 4.4, -2.5], s: [0.15, 2.4, 2.2] },
    { p: [-W / 2 - 0.06, 4.4, 2.5], s: [0.15, 2.4, 2.2] },
    // gable window
    { p: [0, H + 1.6, D / 2 + 0.75], s: [1.3, 1.3, 0.15] },
  ];

  return (
    <group position={position} scale={PROP_SCALE}>
      {/* Foundation */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.6, 0.7, D + 0.6]} />
        <meshStandardMaterial color="#4a4757" roughness={0.9} flatShading />
      </mesh>
      {/* Body */}
      <mesh position={[0, 0.7 + H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, H, D]} />
        <meshStandardMaterial color={COLORS.siding} roughness={0.85} flatShading />
      </mesh>
      {/* Roof */}
      <mesh geometry={roofGeo} position={[0, 0.7 + H, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.roof} roughness={0.7} flatShading />
      </mesh>
      {/* Chimney */}
      <mesh position={[2.6, H + 3.6, -2.5]} castShadow>
        <boxGeometry args={[1.2, 3, 1.2]} />
        <meshStandardMaterial color="#6b6380" roughness={0.9} flatShading />
      </mesh>
      {/* Door + step */}
      <mesh position={[0, 0.7 + 3.4, D / 2 + 0.06]}>
        <boxGeometry args={[2.2, 6.8, 0.15]} />
        <meshStandardMaterial color="#5266eb" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.35, D / 2 + 1]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 0.7, 1.6]} />
        <meshStandardMaterial color="#5d5b6b" roughness={0.9} flatShading />
      </mesh>
      {windows.map((w, i) => (
        <group key={i} position={w.p}>
          <mesh material={windowMat}>
            <boxGeometry args={w.s} />
          </mesh>
        </group>
      ))}
      {/* Porch lamp */}
      <mesh position={[1.7, 0.7 + 6.4, D / 2 + 0.25]} material={windowMat}>
        <boxGeometry args={[0.4, 0.6, 0.4]} />
      </mesh>
      <pointLight
        ref={porch}
        position={[1.7, 7.2, D / 2 + 1.8]}
        color={COLORS.windowGlow}
        intensity={20}
        distance={22}
        decay={1}
      />
    </group>
  );
}

function Palm({ position, lean = 0.12, height = 13, phase = 0 }: { position: [number, number, number]; lean?: number; height?: number; phase?: number }) {
  const simRef = useSim();
  const crown = useRef<THREE.Group>(null);
  const segments = 7;
  const segH = height / segments;

  useFrame(() => {
    const s = simRef.current;
    if (!crown.current) return;
    const amt = s.reduced ? 0.015 : 0.06;
    crown.current.rotation.z = Math.sin(s.time * 0.9 + phase) * amt;
    crown.current.rotation.x = Math.sin(s.time * 0.7 + phase * 2) * amt * 0.6;
  });

  const trunk = Array.from({ length: segments }, (_, i) => {
    const t = i / segments;
    return {
      x: Math.pow(t, 1.6) * lean * height,
      y: i * segH + segH / 2,
      r: 0.55 - t * 0.22,
    };
  });
  const topX = lean * height;

  return (
    <group position={position} scale={PROP_SCALE}>
      {trunk.map((s, i) => (
        <mesh key={i} position={[s.x, s.y, 0]} rotation={[0, 0, -lean * 1.2 * (i / segments)]} castShadow>
          <cylinderGeometry args={[s.r * 0.92, s.r, segH * 1.02, 6]} />
          <meshStandardMaterial color={COLORS.palmTrunk} roughness={1} flatShading />
        </mesh>
      ))}
      <group ref={crown} position={[topX, height, 0]}>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return (
            <group key={i} rotation={[0, a, 0]}>
              <mesh position={[2.6, -0.6, 0]} rotation={[0, 0, -0.45 - (i % 2) * 0.2]} castShadow>
                <coneGeometry args={[0.9, 6, 3]} />
                <meshStandardMaterial
                  color={COLORS.palmLeaf}
                  roughness={0.8}
                  flatShading
                  emissive={COLORS.palmLeaf}
                  emissiveIntensity={0.08}
                />
              </mesh>
            </group>
          );
        })}
        <mesh>
          <icosahedronGeometry args={[0.8, 0]} />
          <meshStandardMaterial color="#5a4a40" flatShading />
        </mesh>
      </group>
    </group>
  );
}

function Car({ position }: { position: [number, number, number] }) {
  const simRef = useSim();
  const lights = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    if (lights.current) lights.current.emissiveIntensity = 0.4 + simRef.current.windowGlow * 1.4;
  });
  const wheels: [number, number, number][] = [
    [-2.9, 1.05, 4.2],
    [2.9, 1.05, 4.2],
    [-2.9, 1.05, -4.2],
    [2.9, 1.05, -4.2],
  ];
  return (
    <group position={position} scale={PROP_SCALE}>
      <RoundedBox args={[5.8, 2.4, 13]} radius={0.6} smoothness={2} position={[0, 2.3, 0]} castShadow>
        <meshStandardMaterial color={COLORS.car} roughness={0.45} metalness={0.15} flatShading />
      </RoundedBox>
      <RoundedBox args={[5.2, 1.9, 6.5]} radius={0.5} smoothness={2} position={[0, 4.2, -0.6]} castShadow>
        <meshStandardMaterial color="#26243a" roughness={0.2} metalness={0.4} />
      </RoundedBox>
      {wheels.map((p, i) => (
        <mesh key={i} position={p} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[1.05, 1.05, 0.8, 10]} />
          <meshStandardMaterial color="#121118" roughness={0.9} flatShading />
        </mesh>
      ))}
      {/* Headlights (+z) and tail lights (-z) */}
      {[-1.9, 1.9].map((x) => (
        <mesh key={`h${x}`} position={[x, 2.6, 6.52]}>
          <boxGeometry args={[1.1, 0.5, 0.1]} />
          <meshStandardMaterial ref={x < 0 ? lights : undefined} color="#fff4e0" emissive="#fff1d6" emissiveIntensity={1} />
        </mesh>
      ))}
      {[-1.9, 1.9].map((x) => (
        <mesh key={`t${x}`} position={[x, 2.6, -6.52]}>
          <boxGeometry args={[1.1, 0.5, 0.1]} />
          <meshStandardMaterial color="#ff4a3d" emissive="#ff3b2f" emissiveIntensity={1.2} />
        </mesh>
      ))}
    </group>
  );
}

function LampPost({ position }: { position: [number, number, number] }) {
  const simRef = useSim();
  const bulb = useRef<THREE.MeshStandardMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    const g = simRef.current.windowGlow;
    if (bulb.current) bulb.current.emissiveIntensity = 0.3 + g * 2.4;
    if (light.current) light.current.intensity = g * 34;
  });
  return (
    <group position={position} scale={PROP_SCALE}>
      <mesh position={[0, 6, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.26, 12, 6]} />
        <meshStandardMaterial color="#2c2a3a" roughness={0.6} flatShading />
      </mesh>
      <mesh position={[0.9, 12, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.12, 0.12, 1.9, 5]} />
        <meshStandardMaterial color="#2c2a3a" />
      </mesh>
      <mesh position={[1.8, 11.6, 0]}>
        <octahedronGeometry args={[0.55, 0]} />
        <meshStandardMaterial ref={bulb} color="#fff3dc" emissive={COLORS.windowGlow} emissiveIntensity={2} />
      </mesh>
      <pointLight ref={light} position={[1.8, 10.8, 0]} color={COLORS.windowGlow} intensity={30} distance={30} decay={1} />
    </group>
  );
}

/** Cottage, palms, car and lamp post placed on the lot, sidewalk and street. */
export function Props({ streetFt }: { streetFt: number }) {
  const street = yFt(streetFt);
  const walk = yFt(streetFt + LAYOUT.walkAboveStreetFt);
  const lot = yFt(streetFt + LAYOUT.lotAboveStreetFt);
  return (
    <group>
      <Cottage position={[47, lot, -3]} />
      <Palm position={[37, lot, 12]} lean={0.1} phase={0.4} />
      <Palm position={[5, walk, -13]} lean={-0.14} height={14} phase={1.7} />
      <Car position={[26, street, 3]} />
      <LampPost position={[5, walk, 11]} />
    </group>
  );
}
