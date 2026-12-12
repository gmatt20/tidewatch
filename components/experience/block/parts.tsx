"use client";

/** Scene parts for the real-block view. All per-frame state comes from the shared sim. */
import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { MeshReflectorMaterial, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ExperienceStore } from "../store";
import { stepSpring, useSim, type Spring } from "../scene/sim";
import {
  BASE_FT,
  GROUND_MIN,
  GROUND_SPAN,
  MASK_RANGE,
  ftOf,
  yOf,
  type Block,
} from "./data";

export const FLOOR_Y = yOf(BASE_FT) - 40;

/** Land-side flood level, eased. Owned by BlockScene, stepped by FloodDriver. */
export type BlockSim = { flood: Spring; landMinFt: number; hasShore: boolean };

export function FloodDriver({ bs }: { bs: BlockSim }) {
  const simRef = useSim();
  const bsRef = useRef(bs);
  useFrame((_, delta) => {
    const s = simRef.current;
    const b = bsRef.current;
    const dt = Math.min(delta, 1 / 20);
    const level = s.level.x;
    const barrier = b.hasShore && s.hasWall ? s.wall.x : -Infinity;
    const rest = b.landMinFt - 0.5;
    const flooding = level > barrier;
    const target = flooding ? level : rest;
    const prev = b.flood.init ? b.flood.x : rest;
    const omega = flooding ? (target > prev ? 1.6 : 5) : 0.8;
    stepSpring(b.flood, target, omega, dt);
    if (b.flood.x > level) b.flood.x = level;
  }, -0.5);
  return null;
}

/* ------------------------------------------------------------------ ground */

export function Ground({ block }: { block: Block }) {
  const simRef = useSim();
  const shaderRef = useRef<{ uniforms: Record<string, THREE.IUniform> } | null>(
    null,
  );

  const { top, skirt } = useMemo(() => {
    const { cols, rows, step, halfM, ft, land } = block;
    const pos = new Float32Array(cols * rows * 3);
    const aFt = new Float32Array(cols * rows);
    const aLand = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        pos[i * 3] = -halfM + (c + 0.5) * step;
        pos[i * 3 + 1] = yOf(ft[i]);
        pos[i * 3 + 2] = -halfM + (r + 0.5) * step;
        aFt[i] = ft[i];
        aLand[i] = land[i];
      }
    }
    const idx: number[] = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const top = new THREE.BufferGeometry();
    top.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    top.setAttribute("aFt", new THREE.BufferAttribute(aFt, 1));
    top.setAttribute("aLand", new THREE.BufferAttribute(aLand, 1));
    top.setIndex(idx);
    top.computeVertexNormals();

    // Cut-away sides: from the ground edge down to the slab base.
    const ring: number[] = [];
    for (let c = 0; c < cols; c++) ring.push(c); // north edge, west->east
    for (let r = 1; r < rows; r++) ring.push(r * cols + cols - 1); // east edge
    for (let c = cols - 2; c >= 0; c--) ring.push((rows - 1) * cols + c); // south edge
    for (let r = rows - 2; r >= 1; r--) ring.push(r * cols); // west edge
    const sp: number[] = [];
    const col: number[] = [];
    const base = yOf(BASE_FT);
    const hi = new THREE.Color("#2a2a31");
    const lo = new THREE.Color("#060608");
    const si: number[] = [];
    ring.forEach((i, k) => {
      sp.push(
        pos[i * 3],
        pos[i * 3 + 1],
        pos[i * 3 + 2],
        pos[i * 3],
        base,
        pos[i * 3 + 2],
      );
      col.push(hi.r, hi.g, hi.b, lo.r, lo.g, lo.b);
      const n = (k + 1) % ring.length;
      si.push(k * 2, k * 2 + 1, n * 2, n * 2, k * 2 + 1, n * 2 + 1);
    });
    const skirt = new THREE.BufferGeometry();
    skirt.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    skirt.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    skirt.setIndex(si);
    skirt.computeVertexNormals();
    return { top, skirt };
  }, [block]);

  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: "#26262d",
      roughness: 0.95,
      metalness: 0,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uLevel = { value: 0 };
      shader.uniforms.uFlood = { value: new THREE.Color("#ff4d4d") };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float aFt;\nattribute float aLand;\nvarying float vFt;\nvarying float vLand;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvFt = aFt;\nvLand = aLand;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform float uLevel;\nuniform vec3 uFlood;\nvarying float vFt;\nvarying float vLand;",
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float sand = vLand * (1.0 - smoothstep(3.5, 6.0, vFt));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.37), sand * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.08, 0.11), (1.0 - vLand) * 0.8);
          float w = fwidth(vFt);
          float cl = 1.0 - smoothstep(0.0, w * 1.3, abs(fract(vFt + 0.5) - 0.5));
          float near = 1.0 - smoothstep(1.0, 5.0, abs(vFt - uLevel));
          diffuseColor.rgb += vec3(0.5) * cl * near * vLand * 0.5;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float below = step(0.5, vLand) * smoothstep(0.0, 0.25, uLevel - vFt);
          totalEmissiveRadiance += uFlood * below * 0.55;
          diffuseColor.rgb = mix(diffuseColor.rgb, uFlood * 0.5, below * 0.5);`,
        );
      shaderRef.current = shader;
    };
    return m;
  }, []);

  useFrame(() => {
    const sh = shaderRef.current;
    if (sh) sh.uniforms.uLevel.value = simRef.current.level.x;
  });

  return (
    <group>
      <mesh geometry={top} material={material} receiveShadow />
      <mesh geometry={skirt}>
        <meshStandardMaterial vertexColors roughness={1} metalness={0} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------- water */

const waterVertex = /* glsl */ `
uniform float uTime;
uniform float uLevelY;
uniform float uAmp;
attribute float aTop;
attribute float aGroundY;
varying vec3 vWorld;
varying float vSide;
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  if (aTop > -0.5) {
    // Side face: from the ground edge up to the water line.
    p.y = aTop > 0.5 ? max(uLevelY, aGroundY) : aGroundY;
    vSide = 1.0;
  } else {
    p.y = uLevelY + uAmp * (sin(p.x * 0.09 + uTime * 0.9) + 0.6 * sin(p.z * 0.13 - uTime * 1.3));
    vSide = 0.0;
  }
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const waterFragment = /* glsl */ `
uniform float uTime;
uniform float uLevelFt;
uniform float uLevelY;
uniform float uLayer;
uniform float uHalf;
uniform float uOpacity;
uniform sampler2D uMask;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uGlow;
uniform vec3 uKeyColor;
uniform vec3 uKeyDir;
uniform float uKeyIntensity;
varying vec3 vWorld;
varying float vSide;
#include <fog_pars_fragment>
void main() {
  vec2 uv = (vWorld.xz + uHalf) / (2.0 * uHalf);
  vec4 m = texture2D(uMask, uv);
  float f = (m.r * 2.0 - 1.0) * ${MASK_RANGE.toFixed(1)};
  if (uLayer < 0.5 ? f > 0.0 : f < 0.0) discard;
  float groundFt = ${GROUND_MIN.toFixed(1)} + m.g * ${GROUND_SPAN.toFixed(1)};
  float depth = max(uLevelFt - groundFt, 0.0);
  float absorb = 1.0 - exp(-depth / 5.0);
  vec3 col;
  float a;
  if (vSide > 0.5) {
    float k = clamp((uLevelY - vWorld.y) / 18.0, 0.0, 1.0);
    col = mix(uGlow * 0.8, uDeep * 0.5, sqrt(k));
    float line = 1.0 - smoothstep(0.0, 0.6, uLevelY - vWorld.y);
    col += uGlow * line * 0.8;
    a = uOpacity * (0.7 + 0.2 * k) + line * 0.2;
  } else {
    vec2 q = vWorld.xz;
    float t = uTime;
    vec3 n = normalize(vec3(
      0.10 * sin(q.x * 0.35 + t * 1.3) + 0.06 * sin(q.x * 0.9 + q.y * 0.4 - t * 2.1) + 0.03 * sin(q.y * 2.3 + t * 3.0),
      1.0,
      0.10 * sin(q.y * 0.31 - t * 1.1) + 0.06 * sin(q.y * 1.1 - q.x * 0.5 + t * 1.7) + 0.03 * sin(q.x * 2.7 - t * 2.6)));
    vec3 v = normalize(cameraPosition - vWorld);
    float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    col = mix(uShallow, uDeep, absorb);
    col = mix(col, uGlow * 0.9, 0.25);
    vec3 sky = mix(vec3(0.02, 0.03, 0.08), uKeyColor * 0.35, 0.5);
    col = mix(col, sky, fres * 0.7);
    vec3 h = normalize(normalize(uKeyDir) + v);
    col += uKeyColor * pow(max(dot(n, h), 0.0), 220.0) * uKeyIntensity * 2.0;
    float foam = (1.0 - smoothstep(0.0, 0.5, -f)) * (0.6 + 0.4 * sin(q.x * 1.7 + q.y * 1.3 + t * 2.0));
    col = mix(col, vec3(0.9, 0.97, 1.0), foam * 0.35 * step(uLayer, 0.5));
    a = uOpacity * mix(0.45, 0.92, absorb) + fres * 0.2;
  }
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function waterGeometry(block: Block) {
  const e = block.extent;
  const seg = 96;
  const surf = new THREE.PlaneGeometry(2 * e, 2 * e, seg, seg);
  surf.rotateX(-Math.PI / 2);
  const count = surf.attributes.position.count;
  surf.setAttribute(
    "aTop",
    new THREE.Float32BufferAttribute(new Float32Array(count).fill(-1), 1),
  );
  surf.setAttribute(
    "aGroundY",
    new THREE.Float32BufferAttribute(new Float32Array(count), 1),
  );
  surf.deleteAttribute("uv");
  surf.deleteAttribute("normal");

  // Four side faces, sampled along each edge, nudged just outside the ground skirt.
  const pos: number[] = [];
  const top: number[] = [];
  const gy: number[] = [];
  const idx: number[] = [];
  const o = e + 0.05;
  const N = 120;
  const sides: [number, number, number, number][] = [
    [-o, -o, o, -o],
    [o, -o, o, o],
    [o, o, -o, o],
    [-o, o, -o, -o],
  ];
  for (const [x0, z0, x1, z1] of sides) {
    const start = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const g = yOf(
        block.groundAt(
          Math.max(-e, Math.min(e, x)),
          Math.max(-e, Math.min(e, z)),
        ),
      );
      pos.push(x, 0, z, x, 0, z);
      top.push(0, 1);
      gy.push(g, g);
      if (i < N) {
        const a = start + i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const side = new THREE.BufferGeometry();
  side.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  side.setAttribute("aTop", new THREE.Float32BufferAttribute(top, 1));
  side.setAttribute("aGroundY", new THREE.Float32BufferAttribute(gy, 1));
  side.setIndex(idx);
  side.boundingSphere = new THREE.Sphere(new THREE.Vector3(), e * 2);
  surf.boundingSphere = new THREE.Sphere(new THREE.Vector3(), e * 2);
  return { surf, side };
}

export function Water({
  block,
  bs,
  layer,
}: {
  block: Block;
  bs: BlockSim;
  layer: 0 | 1;
}) {
  const simRef = useSim();
  const group = useRef<THREE.Group>(null);
  const surfMat = useRef<THREE.ShaderMaterial>(null);
  const sideMat = useRef<THREE.ShaderMaterial>(null);
  const bsRef = useRef(bs);
  const geo = useMemo(() => waterGeometry(block), [block]);

  const uniforms = useMemo(
    () => ({
      ...THREE.UniformsLib.fog,
      uTime: { value: 0 },
      uAmp: { value: 0.15 },
      uLevelFt: { value: 0 },
      uLevelY: { value: 0 },
      uLayer: { value: layer },
      uHalf: { value: block.halfM },
      uOpacity: { value: layer === 0 ? 0.85 : 0.75 },
      uMask: { value: block.mask },
      uShallow: { value: new THREE.Color(layer === 0 ? "#3fd0d8" : "#7dd3fc") },
      uDeep: { value: new THREE.Color("#0b2f5a") },
      uGlow: { value: new THREE.Color("#7dd3fc") },
      uKeyColor: { value: new THREE.Color() },
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
      uKeyIntensity: { value: 1 },
    }),
    [block, layer],
  );
  const sideUniforms = useMemo(
    () => ({ ...uniforms, uAmp: { value: 0 } }),
    [uniforms],
  );

  useFrame(() => {
    const s = simRef.current;
    const g = group.current;
    if (!g || !surfMat.current || !sideMat.current) return;
    const level = layer === 0 ? s.level.x : bsRef.current.flood.x;
    const visible = layer === 0 || level > bsRef.current.landMinFt - 0.3;
    g.visible = visible;
    if (!visible) return;
    for (const m of [surfMat.current, sideMat.current]) {
      const u = m.uniforms;
      u.uTime.value = s.reduced ? s.time * 0.3 : s.time;
      u.uLevelFt.value = level;
      u.uLevelY.value = yOf(level);
      u.uKeyColor.value.copy(s.keyColor);
      u.uKeyDir.value.copy(s.keyDir);
      u.uKeyIntensity.value = s.keyIntensity;
    }
    surfMat.current.uniforms.uAmp.value = s.reduced ? 0.05 : 0.15;
  });

  return (
    <group ref={group}>
      <mesh geometry={geo.side} renderOrder={1}>
        <shaderMaterial
          ref={sideMat}
          vertexShader={waterVertex}
          fragmentShader={waterFragment}
          uniforms={sideUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          fog
        />
      </mesh>
      <mesh geometry={geo.surf} renderOrder={2}>
        <shaderMaterial
          ref={surfMat}
          vertexShader={waterVertex}
          fragmentShader={waterFragment}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          fog
        />
      </mesh>
    </group>
  );
}

/* --------------------------------------------------------------- buildings */

export function Buildings({ block }: { block: Block }) {
  const edges = useMemo(
    () =>
      block.buildings ? new THREE.EdgesGeometry(block.buildings, 25) : null,
    [block],
  );
  const homeEdges = useMemo(
    () =>
      block.home ? new THREE.EdgesGeometry(block.home.geometry, 25) : null,
    [block],
  );
  return (
    <group>
      {block.buildings && (
        <mesh geometry={block.buildings} castShadow receiveShadow>
          <meshStandardMaterial
            color="#e9e9ee"
            roughness={0.92}
            metalness={0}
          />
        </mesh>
      )}
      {edges && (
        <lineSegments geometry={edges}>
          <lineBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.16}
            depthWrite={false}
          />
        </lineSegments>
      )}
      {block.home && (
        <mesh geometry={block.home.geometry} scale={[1.002, 1.002, 1.002]}>
          <meshStandardMaterial
            color="#ffffff"
            emissive="#ffffff"
            emissiveIntensity={0.18}
            roughness={0.8}
          />
        </mesh>
      )}
      {homeEdges && (
        <lineSegments geometry={homeEdges} renderOrder={6}>
          <lineBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.95}
            depthTest={false}
          />
        </lineSegments>
      )}
    </group>
  );
}

/* ----------------------------------------------------------------- seawall */

const WALL_T = 1.4;
const CAP_T = 2.0;
const CAP_H = 0.9;
const WALL_BOTTOM_FT = -4;

/** Builds thin boxes along each shoreline segment, y from 0 to 1 (scaled per frame). */
function wallGeometry(block: Block, thickness: number) {
  const geos: THREE.BufferGeometry[] = [];
  for (const s of block.shore) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    if (len < 0.05) continue;
    const g = new THREE.BoxGeometry(len + thickness * 0.5, 1, thickness);
    g.translate(0, 0.5, 0);
    g.rotateY(-Math.atan2(s.bz - s.az, s.bx - s.ax));
    g.translate((s.ax + s.bx) / 2, 0, (s.az + s.bz) / 2);
    geos.push(g.toNonIndexed());
    g.dispose();
  }
  if (!geos.length) return null;
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g of geos) {
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

const concrete = new THREE.Color("#8d8a84");
const plane = new THREE.Plane();
const hit = new THREE.Vector3();
const normal = new THREE.Vector3();

export function Seawall({
  block,
  store,
}: {
  block: Block;
  store: ExperienceStore;
}) {
  const simRef = useSim();
  const get = useThree((s) => s.get);
  const wall = useRef<THREE.Mesh>(null);
  const cap = useRef<THREE.Mesh>(null);
  const capMat = useRef<THREE.MeshStandardMaterial>(null);
  const wallMat = useRef<THREE.MeshStandardMaterial>(null);
  const handle = useRef<THREE.Group>(null);
  const handleMat = useRef<THREE.MeshStandardMaterial>(null);
  const alarm = useRef<THREE.PointLight>(null);
  const hovered = useRef(false);
  const drag = useRef<{ startFt: number; startWall: number } | null>(null);
  const geo = useMemo(
    () => ({
      wall: wallGeometry(block, WALL_T),
      cap: wallGeometry(block, CAP_T),
    }),
    [block],
  );
  const h = block.handle;

  const streetFt = store.briefing.elevation.streetFt;
  const minFt = streetFt - 1;
  const maxFt = streetFt + 6;

  const pointerFt = (e: ThreeEvent<PointerEvent>): number | null => {
    if (!h) return null;
    const cam = e.camera.position;
    normal.set(cam.x - h.x, 0, cam.z - h.z);
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    hit.set(h.x, 0, h.z);
    plane.setFromNormalAndCoplanarPoint(normal, hit);
    if (!e.ray.intersectPlane(plane, hit)) return null;
    return ftOf(hit.y);
  };
  const setCursor = (c: string) => {
    get().gl.domElement.style.cursor = c;
  };
  const controlsEnabled = (on: boolean) => {
    const c = get().controls as unknown as { enabled: boolean } | null;
    if (c) c.enabled = on;
  };
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    const s = store.getState();
    if (s.wallFt === null) return;
    e.stopPropagation();
    const ft = pointerFt(e);
    if (ft === null) return;
    (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
    drag.current = { startFt: ft, startWall: s.wallFt };
    simRef.current.dragging = true;
    simRef.current.lastInteraction = simRef.current.time;
    controlsEnabled(false);
    setCursor("grabbing");
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const ft = pointerFt(e);
    if (ft === null) return;
    const next = Math.min(
      maxFt,
      Math.max(minFt, d.startWall + (ft - d.startFt)),
    );
    store.set({ wallFt: Math.round(next * 10) / 10 });
    simRef.current.lastInteraction = simRef.current.time;
  };
  const endDrag = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    drag.current = null;
    simRef.current.dragging = false;
    simRef.current.lastInteraction = simRef.current.time;
    (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
    controlsEnabled(true);
    setCursor(hovered.current ? "grab" : "");
  };

  useFrame(() => {
    const s = simRef.current;
    const visible = s.hasWall;
    const top = yOf(s.wall.x);
    const bottom = yOf(WALL_BOTTOM_FT);
    const over = s.overWall;
    const pulse = s.reduced ? 0.8 : 0.6 + 0.4 * Math.sin(s.time * 5);
    if (wall.current) {
      wall.current.visible = visible;
      wall.current.position.y = bottom;
      wall.current.scale.y = Math.max(0.01, top - CAP_H - bottom);
    }
    if (cap.current) {
      cap.current.visible = visible;
      cap.current.position.y = top - CAP_H;
      cap.current.scale.y = CAP_H;
    }
    if (capMat.current)
      capMat.current.emissiveIntensity = over * (0.8 + 1.4 * pulse);
    if (wallMat.current)
      wallMat.current.emissiveIntensity = over * 0.25 * pulse;
    if (alarm.current) {
      alarm.current.intensity = visible ? over * 3000 * pulse : 0;
      alarm.current.position.y = top + 12;
    }
    if (handle.current && handleMat.current) {
      handle.current.visible = visible;
      handle.current.position.y = top;
      const active = drag.current ? 1 : hovered.current ? 0.7 : 0;
      const breathe = s.reduced
        ? 0
        : 0.2 * (0.5 + 0.5 * Math.sin(s.time * 2.2));
      handleMat.current.emissiveIntensity = 0.5 + breathe + active * 1.5;
      handle.current.scale.setScalar(1 + active * 0.15);
    }
  });

  if (!geo.wall || !geo.cap) return null;
  return (
    <group>
      <mesh ref={wall} geometry={geo.wall} castShadow receiveShadow>
        <meshStandardMaterial
          ref={wallMat}
          color={concrete}
          roughness={0.9}
          emissive="#ff4d4d"
          emissiveIntensity={0}
        />
      </mesh>
      <mesh ref={cap} geometry={geo.cap} castShadow>
        <meshStandardMaterial
          ref={capMat}
          color="#b9b6b0"
          roughness={0.8}
          emissive="#ff4d4d"
          emissiveIntensity={0}
        />
      </mesh>
      {h && (
        <>
          <pointLight
            ref={alarm}
            color="#ff4d4d"
            position={[h.x, 0, h.z]}
            intensity={0}
            distance={120}
            decay={1.4}
          />
          <group
            ref={handle}
            position={[h.x, 0, h.z]}
            rotation={[0, -Math.atan2(h.dz, h.dx), 0]}
          >
            <mesh position={[0, 1.4, 0]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[1.1, 22, 4, 10]} />
              <meshStandardMaterial
                ref={handleMat}
                color="#141418"
                emissive="#f5f5f7"
                emissiveIntensity={0.5}
                roughness={0.4}
              />
            </mesh>
            <mesh
              position={[0, 1.5, 0]}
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
              <boxGeometry args={[30, 9, 10]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}

/* ------------------------------------------------------ lights and staging */

export function Lights({ block }: { block: Block }) {
  const simRef = useSim();
  const key = useRef<THREE.DirectionalLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const water = useRef<THREE.PointLight>(null);
  const e = block.extent;
  const bp = block.bayPoint;

  useFrame(() => {
    const s = simRef.current;
    if (key.current) {
      key.current.color.copy(s.keyColor);
      key.current.intensity = s.keyIntensity;
      key.current.position.copy(s.keyDir).multiplyScalar(500);
    }
    if (ambient.current) ambient.current.intensity = s.ambient * 1.4;
    if (water.current) water.current.position.y = yOf(s.level.x) + 10;
  });

  return (
    <>
      <color attach="background" args={["#000000"]} />
      <ambientLight ref={ambient} intensity={0.25} color="#c9ceff" />
      <directionalLight
        ref={key}
        castShadow
        position={[200, 400, 200]}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.4}
        shadow-camera-left={-e * 1.2}
        shadow-camera-right={e * 1.2}
        shadow-camera-top={e * 1.2}
        shadow-camera-bottom={-e * 1.2}
        shadow-camera-near={10}
        shadow-camera-far={1400}
      />
      <directionalLight
        color="#7f8cff"
        intensity={0.8}
        position={[-300, 200, -500]}
      />
      {bp && (
        <pointLight
          ref={water}
          color="#7dd3fc"
          position={[bp.x, 10, bp.z]}
          intensity={1500}
          distance={200}
          decay={1.2}
        />
      )}
    </>
  );
}

const STAR_COUNT = 600;

export function Stars() {
  const simRef = useSim();
  const mat = useRef<THREE.PointsMaterial>(null);
  const geo = useMemo(() => {
    const pos = new Float32Array(STAR_COUNT * 3);
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < STAR_COUNT; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = 1600 + rnd() * 900;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = Math.abs(r * u) * 0.9 + FLOOR_Y;
      pos[i * 3 + 2] = r * s * Math.sin(th);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useFrame(() => {
    if (mat.current) mat.current.opacity = simRef.current.starOpacity * 0.6;
  });
  return (
    <points geometry={geo} frustumCulled={false}>
      <pointsMaterial
        ref={mat}
        color="#dfe4ff"
        size={1.6}
        sizeAttenuation={false}
        transparent
        depthWrite={false}
        fog={false}
      />
    </points>
  );
}

export function Floor() {
  const small = useThree((s) => s.size.width < 640);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y, 0]}>
      <planeGeometry args={[6000, 6000]} />
      <MeshReflectorMaterial
        resolution={small ? 256 : 512}
        blur={[400, 120]}
        mixBlur={1}
        mixStrength={2.2}
        mirror={0.7}
        depthScale={0.8}
        minDepthThreshold={0.3}
        maxDepthThreshold={1.4}
        color="#050508"
        metalness={0.6}
        roughness={0.9}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------ camera */

const AZ_SWAY = 0.9;
const IDLE_RESUME_S = 9;
const POLAR = 0.95;
const FOV = 34;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Orbit framed to fit the whole slab, no pan, clamped arc, slow idle sway. */
export function Rig({
  block,
  reduced,
  targetY,
}: {
  block: Block;
  reduced: boolean;
  targetY: number;
}) {
  const simRef = useSim();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const get = useThree((s) => s.get);
  const aspect = useThree(
    (s) => Math.round((s.size.width / Math.max(1, s.size.height)) * 10) / 10,
  );
  const direction = useRef(1);
  const interacting = useRef(false);

  // Face the slab from the bay side of the wall nearest the address.
  const h = block.handle;
  const bp = block.bayPoint;
  const center = h && bp ? Math.atan2(bp.x - h.x, bp.z - h.z) : 0.5;

  const fit = useMemo(() => {
    const r = block.extent * 1.25;
    const half = (FOV / 2) * (Math.PI / 180);
    const hHalf = Math.atan(Math.tan(half) * aspect);
    return r / Math.sin(Math.min(half, hHalf));
  }, [block, aspect]);

  useEffect(() => {
    const d = fit;
    const camera = get().camera;
    camera.position.set(
      d * Math.sin(POLAR) * Math.sin(center),
      targetY + d * Math.cos(POLAR),
      d * Math.sin(POLAR) * Math.cos(center),
    );
    camera.near = 1;
    camera.far = d * 6;
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
    controls.current?.update();
  }, [get, fit, center, targetY]);

  useFrame(() => {
    const c = controls.current;
    if (!c) return;
    const s = simRef.current;
    const idle =
      !interacting.current &&
      !s.dragging &&
      s.time - s.lastInteraction > IDLE_RESUME_S;
    c.autoRotate = !reduced && idle;
    const rel = wrap(c.getAzimuthalAngle() - center);
    if (rel > AZ_SWAY - 0.1) direction.current = -1;
    else if (rel < -AZ_SWAY + 0.1) direction.current = 1;
    c.autoRotateSpeed = -direction.current * 0.3;
  });

  return (
    <>
      <fog attach="fog" args={["#000000", fit * 1.2, fit * 3.2]} />
      <OrbitControls
        ref={controls}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.6}
        zoomSpeed={0.7}
        minDistance={fit * 0.35}
        maxDistance={fit * 1.35}
        minPolarAngle={0.35}
        maxPolarAngle={1.4}
        minAzimuthAngle={wrap(center - AZ_SWAY - 0.4)}
        maxAzimuthAngle={wrap(center + AZ_SWAY + 0.4)}
        target={[0, targetY, 0]}
        onStart={() => {
          interacting.current = true;
          simRef.current.lastInteraction = simRef.current.time;
        }}
        onEnd={() => {
          interacting.current = false;
          simRef.current.lastInteraction = simRef.current.time;
        }}
      />
    </>
  );
}
