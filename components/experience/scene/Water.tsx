"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { COLORS, LAYOUT, ROOT_OFFSET, yFt } from "./constants";
import { useSim, type Sim } from "./sim";
import {
  pointsFragment,
  pointsVertex,
  spillFragment,
  waterSurfaceFragment,
  waterSurfaceVertex,
  waterVolumeFragment,
  worldVertex,
} from "./shaders";

const DEPTH = LAYOUT.z1 - LAYOUT.z0;
const Z_MID = (LAYOUT.z0 + LAYOUT.z1) / 2;

type BodyProps = {
  x0: number;
  x1: number;
  glow: string;
  surfaceOpacity: number;
  volumeOpacity: number;
  /** Bottom of the water, ft NAVD88. */
  bottomFt: (sim: Sim) => number;
  /** Top of the water, ft NAVD88, or null to hide. */
  levelFt: (sim: Sim) => number | null;
};

/** A translucent block of water with an animated, glowing surface. */
function WaterBody({ x0, x1, glow, surfaceOpacity, volumeOpacity, bottomFt, levelFt }: BodyProps) {
  const simRef = useSim();
  const group = useRef<THREE.Group>(null);
  const surface = useRef<THREE.Mesh>(null);
  const volume = useRef<THREE.Mesh>(null);
  const surfaceMat = useRef<THREE.ShaderMaterial>(null);
  const volumeMat = useRef<THREE.ShaderMaterial>(null);
  const width = x1 - x0;

  const surfaceGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, DEPTH, Math.ceil(width * 1.6), Math.ceil(DEPTH * 1.6));
    g.rotateX(-Math.PI / 2);
    return g;
  }, [width]);
  const volumeGeo = useMemo(() => {
    const g = new THREE.BoxGeometry(width - 0.02, 1, DEPTH - 0.02);
    g.translate(0, 0.5, 0);
    return g;
  }, [width]);

  const surfaceUniforms = useMemo(
    () => ({
      ...THREE.UniformsLib.fog,
      uTime: { value: 0 },
      uAmp: { value: 0.3 },
      uOpacity: { value: surfaceOpacity },
      uDeep: { value: new THREE.Color(COLORS.waterDeep) },
      uGlow: { value: new THREE.Color(glow) },
      uKeyColor: { value: new THREE.Color() },
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
      uKeyIntensity: { value: 1 },
    }),
    [glow, surfaceOpacity],
  );
  const volumeUniforms = useMemo(
    () => ({
      ...THREE.UniformsLib.fog,
      uTime: { value: 0 },
      uOpacity: { value: volumeOpacity },
      uTop: { value: 0 },
      uBottom: { value: 0 },
      uDeep: { value: new THREE.Color(COLORS.waterDeep) },
      uGlow: { value: new THREE.Color(glow) },
    }),
    [glow, volumeOpacity],
  );

  useFrame(() => {
    const s = simRef.current;
    const g = group.current;
    const sm = surfaceMat.current;
    const vm = volumeMat.current;
    if (!g || !sm || !vm || !surface.current || !volume.current) return;
    const top = levelFt(s);
    const bottom = bottomFt(s);
    if (top === null || top <= bottom + 0.02) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const yTop = yFt(top);
    const yBot = yFt(bottom);
    surface.current.position.y = yTop;
    volume.current.position.y = yBot + 0.01;
    volume.current.scale.y = Math.max(0.001, yTop - yBot - 0.08);

    // Shallow water gets calmer swells so it never pokes through the ground.
    const depth = yTop - yBot;
    const amp = (s.reduced ? 0.1 : 0.32) * Math.min(1, depth / 3);
    const u = sm.uniforms;
    u.uTime.value = s.reduced ? s.time * 0.4 : s.time;
    u.uAmp.value = amp;
    u.uKeyColor.value.copy(s.keyColor);
    u.uKeyDir.value.copy(s.keyDir);
    u.uKeyIntensity.value = s.keyIntensity;
    const v = vm.uniforms;
    v.uTime.value = u.uTime.value;
    v.uTop.value = yTop + ROOT_OFFSET[1];
    v.uBottom.value = yBot + ROOT_OFFSET[1];
  });

  return (
    <group ref={group} position={[(x0 + x1) / 2, 0, Z_MID]}>
      <mesh ref={volume} geometry={volumeGeo} renderOrder={1}>
        <shaderMaterial
          ref={volumeMat}
          vertexShader={worldVertex}
          fragmentShader={waterVolumeFragment}
          uniforms={volumeUniforms}
          transparent
          depthWrite={false}
          fog
        />
      </mesh>
      <mesh ref={surface} geometry={surfaceGeo} renderOrder={2}>
        <shaderMaterial
          ref={surfaceMat}
          vertexShader={waterSurfaceVertex}
          fragmentShader={waterSurfaceFragment}
          uniforms={surfaceUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          fog
        />
      </mesh>
    </group>
  );
}

const bayBottom = () => LAYOUT.bayFloorFt;
const bayLevel = (s: Sim) => s.level.x;
const floodBottom = (s: Sim) => s.streetFt;
const floodLevel = (s: Sim) => (s.flood.x > s.streetFt + 0.01 ? s.flood.x : null);

export function BayWater() {
  return (
    <WaterBody
      x0={LAYOUT.bayX0}
      x1={LAYOUT.wallX0}
      glow={COLORS.waterGlow}
      surfaceOpacity={0.9}
      volumeOpacity={0.62}
      bottomFt={bayBottom}
      levelFt={bayLevel}
    />
  );
}

/** Water on the street side. Only appears once the bay pours over the wall. */
export function FloodWater() {
  return (
    <WaterBody
      x0={LAYOUT.wallX1}
      x1={LAYOUT.lotX1}
      glow={COLORS.floodGlow}
      surfaceOpacity={0.8}
      volumeOpacity={0.55}
      bottomFt={floodBottom}
      levelFt={floodLevel}
    />
  );
}

const PARTICLES = 260;

/** A sheet of water falling down the land face of the wall, plus foam spray. */
export function Spill() {
  const simRef = useSim();
  const dpr = useThree((s) => s.viewport.dpr);
  const sheet = useRef<THREE.Mesh>(null);
  const sheetMat = useRef<THREE.ShaderMaterial>(null);
  const points = useRef<THREE.Points>(null);
  const pointsMat = useRef<THREE.ShaderMaterial>(null);

  const sheetGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(DEPTH, 1, 1, 1);
    g.rotateY(Math.PI / 2);
    g.translate(0, -0.5, 0);
    return g;
  }, []);
  const sheetUniforms = useMemo(
    () => ({
      ...THREE.UniformsLib.fog,
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uGlow: { value: new THREE.Color(COLORS.floodGlow) },
    }),
    [],
  );

  const particles = useMemo(() => {
    const pos = new Float32Array(PARTICLES * 3);
    const alpha = new Float32Array(PARTICLES);
    const phase = new Float32Array(PARTICLES);
    for (let i = 0; i < PARTICLES; i++) phase[i] = (i * 0.618) % 1;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 200);
    return { geo, vel: new Float32Array(PARTICLES * 3), life: new Float32Array(PARTICLES) };
  }, []);
  const particlesRef = useRef(particles);
  const pointUniforms = useMemo(
    () => ({
      uSize: { value: 2.2 },
      uPixelRatio: { value: 1 },
      uTime: { value: 0 },
      uTwinkle: { value: 0 },
      uOpacity: { value: 1 },
      uColor: { value: new THREE.Color("#dffaff") },
    }),
    [],
  );

  useFrame((_, delta) => {
    const s = simRef.current;
    const dt = Math.min(delta, 1 / 20);
    const sm = sheetMat.current;
    const pm = pointsMat.current;
    if (!sheet.current || !sm || !points.current || !pm) return;

    const wallTop = yFt(s.hasWall ? s.wall.x : s.streetFt);
    const landY = yFt(Math.max(s.flood.x, s.streetFt + LAYOUT.walkAboveStreetFt));
    const spill = s.hasWall ? s.spill : 0;

    sheet.current.visible = spill > 0.01;
    sheet.current.position.y = wallTop;
    sheet.current.scale.y = Math.max(0.01, wallTop - landY);
    sm.uniforms.uTime.value = s.reduced ? s.time * 0.5 : s.time;
    sm.uniforms.uOpacity.value = spill * 0.85;

    pm.uniforms.uPixelRatio.value = dpr;
    const p = particlesRef.current;
    const pos = p.geo.attributes.position.array as Float32Array;
    const alpha = p.geo.attributes.aAlpha.array as Float32Array;
    const { vel, life } = p;
    const rate = s.reduced ? spill * 0.35 : spill;
    for (let i = 0; i < PARTICLES; i++) {
      const j = i * 3;
      if (life[i] <= 0) {
        alpha[i] = 0;
        if (Math.random() < rate * dt * 8) {
          pos[j] = LAYOUT.wallX0 + Math.random() * (LAYOUT.wallX1 - LAYOUT.wallX0);
          pos[j + 1] = wallTop + 0.2;
          pos[j + 2] = LAYOUT.z0 + 0.5 + Math.random() * (DEPTH - 1);
          vel[j] = 2 + Math.random() * 6 * (0.5 + spill);
          vel[j + 1] = 2 + Math.random() * 6 * (0.4 + spill);
          vel[j + 2] = (Math.random() - 0.5) * 2;
          life[i] = 1;
        }
        continue;
      }
      vel[j + 1] -= 34 * dt;
      pos[j] += vel[j] * dt;
      pos[j + 1] += vel[j + 1] * dt;
      pos[j + 2] += vel[j + 2] * dt;
      life[i] -= dt * 0.9;
      if (pos[j + 1] < landY) life[i] = 0;
      alpha[i] = Math.max(0, life[i]) * 0.9;
    }
    p.geo.attributes.position.needsUpdate = true;
    p.geo.attributes.aAlpha.needsUpdate = true;
  });

  return (
    <group>
      <mesh ref={sheet} geometry={sheetGeo} position={[LAYOUT.wallX1 + 0.08, 0, Z_MID]} renderOrder={3}>
        <shaderMaterial
          ref={sheetMat}
          vertexShader={worldVertex}
          fragmentShader={spillFragment}
          uniforms={sheetUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          fog
        />
      </mesh>
      <points ref={points} geometry={particles.geo} renderOrder={4} frustumCulled={false}>
        <shaderMaterial
          ref={pointsMat}
          vertexShader={pointsVertex}
          fragmentShader={pointsFragment}
          uniforms={pointUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
