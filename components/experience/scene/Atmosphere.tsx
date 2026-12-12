"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { COLORS, LAYOUT, ROOT_OFFSET, yFt } from "./constants";
import { useSim } from "./sim";
import { pointsFragment, pointsVertex } from "./shaders";

const STAR_COUNT = 700;

/** Faint specks drifting in the void. */
function Stars() {
  const simRef = useSim();
  const dpr = useThree((s) => s.viewport.dpr);
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    const pos = new Float32Array(STAR_COUNT * 3);
    const alpha = new Float32Array(STAR_COUNT);
    const phase = new Float32Array(STAR_COUNT);
    // Deterministic pseudo-random so renders are pure.
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < STAR_COUNT; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = 320 + rnd() * 260;
      const s = Math.sqrt(1 - u * u);
      // Keep them above the mirror floor.
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = Math.abs(r * u) * 0.9 - 20;
      pos[i * 3 + 2] = r * s * Math.sin(th);
      alpha[i] = 0.25 + rnd() * 0.75;
      phase[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    return g;
  }, []);
  const uniforms = useMemo(
    () => ({
      uSize: { value: 2.4 },
      uPixelRatio: { value: 1 },
      uTime: { value: 0 },
      uTwinkle: { value: 0.6 },
      uOpacity: { value: 1 },
      uColor: { value: new THREE.Color("#dfe4ff") },
    }),
    [],
  );
  useFrame(() => {
    const m = mat.current;
    if (!m) return;
    const s = simRef.current;
    m.uniforms.uTime.value = s.time;
    m.uniforms.uTwinkle.value = s.reduced ? 0.15 : 0.6;
    m.uniforms.uOpacity.value = s.starOpacity * 0.7;
    m.uniforms.uPixelRatio.value = dpr;
  });
  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        vertexShader={pointsVertex}
        fragmentShader={pointsFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

const glowColor = new THREE.Color(COLORS.waterGlow);
const hotColor = new THREE.Color(COLORS.wallHotEmissive);

/** Key light (sun or moon), rim light, ambient, water glow, fog and stars. */
export function Atmosphere() {
  const simRef = useSim();
  const key = useRef<THREE.DirectionalLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const water = useRef<THREE.PointLight>(null);
  const alarm = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const s = simRef.current;
    if (key.current) {
      key.current.color.copy(s.keyColor);
      key.current.intensity = s.keyIntensity;
      key.current.position.copy(s.keyDir).multiplyScalar(140);
    }
    if (ambient.current) ambient.current.intensity = s.ambient;
    if (water.current) {
      water.current.position.y = yFt(s.level.x) + ROOT_OFFSET[1] + 3;
      water.current.color.copy(glowColor);
    }
    if (alarm.current) {
      const pulse = s.reduced ? 0.8 : 0.6 + 0.4 * Math.sin(s.time * 5);
      alarm.current.intensity = s.overWall * 40 * pulse;
      alarm.current.color.copy(hotColor);
      alarm.current.position.y = yFt(s.hasWall ? s.wall.x : s.streetFt) + ROOT_OFFSET[1] + 2;
    }
  });

  return (
    <>
      <color attach="background" args={[COLORS.void]} />
      <fog attach="fog" args={[COLORS.void, 190, 560]} />
      <ambientLight ref={ambient} intensity={0.2} color="#b9c1ff" />
      <directionalLight
        ref={key}
        castShadow
        intensity={1.5}
        position={[60, 100, 80]}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.06}
        shadow-camera-left={-75}
        shadow-camera-right={75}
        shadow-camera-top={75}
        shadow-camera-bottom={-75}
        shadow-camera-near={10}
        shadow-camera-far={320}
      />
      {/* Cool rim from behind so the artifact's silhouette glows against the void */}
      <directionalLight color={COLORS.rim} intensity={0.9} position={[-60, 50, -120]} />
      <pointLight
        ref={water}
        position={[(LAYOUT.bayX0 + LAYOUT.wallX0) / 2 + ROOT_OFFSET[0], 10, 10]}
        intensity={18}
        distance={80}
        decay={1}
      />
      <pointLight
        ref={alarm}
        position={[LAYOUT.wallX1 + ROOT_OFFSET[0] + 2, 10, 12]}
        intensity={0}
        distance={50}
        decay={1}
      />
      <Stars />
    </>
  );
}
