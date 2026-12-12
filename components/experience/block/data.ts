/**
 * Block data (public/blocks/{id}.json, written by scripts/build-blocks.mjs)
 * and everything derived from it once: ground grid, bay/land split, shoreline
 * segments and building geometry.
 *
 * World units: 1 = 1 m. x = east, z = south (so north is -z). y comes from
 * feet NAVD88 through `yOf`, which exaggerates the vertical.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type BlockBuilding = {
  ring: [number, number][];
  levels: number | null;
  heightM: number | null;
  kind: string | null;
};

export type BlockData = {
  center: { lat: number; lon: number };
  halfM: number;
  ground: {
    cols: number;
    rows: number;
    stepM: number;
    elevFt: (number | null)[];
  };
  buildings: BlockBuilding[];
};

/** Vertical exaggeration for ground, water and wall (true scale = 1). */
export const VEX = 6;
/** Above this height (ft) the exaggeration eases off so bluffs don't tower. */
export const KNEE_FT = 20;
export const HIGH_VEX = 1.5;
/** Buildings get a gentler exaggeration so houses stay house-shaped. */
export const BUILDING_VEX = 2;
/** Cells below this (ft NAVD88) connected to the slab edge count as open bay. */
export const SHORE_FT = 3;
/** Seabed clamp; null cells (no data) are treated as this deep. */
export const FLOOR_FT = -12;
/** Bottom of the slab. */
export const BASE_FT = -18;

const FT_M = 0.3048;

export const yOf = (ft: number) =>
  ft <= KNEE_FT
    ? ft * FT_M * VEX
    : KNEE_FT * FT_M * VEX + (ft - KNEE_FT) * FT_M * HIGH_VEX;

export const ftOf = (y: number) => {
  const knee = KNEE_FT * FT_M * VEX;
  return y <= knee
    ? y / (FT_M * VEX)
    : KNEE_FT + (y - knee) / (FT_M * HIGH_VEX);
};

export function isBlockData(x: unknown): x is BlockData {
  const d = x as BlockData;
  return (
    !!d &&
    typeof d.halfM === "number" &&
    !!d.ground &&
    Array.isArray(d.ground.elevFt) &&
    d.ground.elevFt.length === d.ground.cols * d.ground.rows &&
    d.ground.cols > 2 &&
    d.ground.elevFt.some((v) => typeof v === "number") &&
    Array.isArray(d.buildings)
  );
}

export type Segment = { ax: number; az: number; bx: number; bz: number };

export type Block = {
  cols: number;
  rows: number;
  step: number;
  /** Half the slab width (grid vertices sit at cell centers). */
  extent: number;
  halfM: number;
  /** Ground ft per cell, nulls replaced by FLOOR_FT. */
  ft: Float32Array;
  /** 1 = land side, 0 = open bay. */
  land: Uint8Array;
  /** R = signed shoreline field, G = ground ft, for the water shaders. */
  mask: THREE.DataTexture;
  shore: Segment[];
  /** Point on the wall nearest the address, with the wall direction there. */
  handle: { x: number; z: number; dx: number; dz: number } | null;
  /** A point in the bay near the handle, for the water label. */
  bayPoint: { x: number; z: number } | null;
  buildings: THREE.BufferGeometry | null;
  home: { geometry: THREE.BufferGeometry; top: THREE.Vector3 } | null;
  groundAt: (x: number, z: number) => number;
};

export const MASK_RANGE = 6;
export const GROUND_MIN = -14;
export const GROUND_SPAN = 40;

export function buildBlock(data: BlockData): Block {
  const { cols, rows, stepM: step } = data.ground;
  const halfM = data.halfM;
  const n = cols * rows;
  const ft = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = data.ground.elevFt[i];
    ft[i] = typeof v === "number" ? Math.max(FLOOR_FT, v) : FLOOR_FT;
  }

  // Open bay: low cells connected to the slab edge (or no-data cells).
  const bay = new Uint8Array(n);
  const queue: number[] = [];
  const low = (i: number) => ft[i] < SHORE_FT || data.ground.elevFt[i] === null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if ((r === 0 || c === 0 || r === rows - 1 || c === cols - 1) && low(i)) {
        bay[i] = 1;
        queue.push(i);
      }
    }
  }
  while (queue.length) {
    const i = queue.pop()!;
    const r = Math.floor(i / cols);
    const c = i % cols;
    const nb = [
      r > 0 ? i - cols : -1,
      r < rows - 1 ? i + cols : -1,
      c > 0 ? i - 1 : -1,
      c < cols - 1 ? i + 1 : -1,
    ];
    for (const j of nb) {
      if (j >= 0 && !bay[j] && low(j)) {
        bay[j] = 1;
        queue.push(j);
      }
    }
  }
  const land = new Uint8Array(n);
  const field = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    land[i] = bay[i] ? 0 : 1;
    field[i] = bay[i]
      ? Math.min(ft[i] - SHORE_FT, -0.05)
      : Math.max(ft[i] - SHORE_FT, 0.05);
  }

  const tex = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const f = Math.min(MASK_RANGE, Math.max(-MASK_RANGE, field[i]));
    tex[i * 4] = Math.round(((f + MASK_RANGE) / (2 * MASK_RANGE)) * 255);
    tex[i * 4 + 1] = Math.round(
      Math.min(1, Math.max(0, (ft[i] - GROUND_MIN) / GROUND_SPAN)) * 255,
    );
    tex[i * 4 + 2] = 0;
    tex[i * 4 + 3] = 255;
  }
  const mask = new THREE.DataTexture(tex, cols, rows, THREE.RGBAFormat);
  mask.magFilter = THREE.LinearFilter;
  mask.minFilter = THREE.LinearFilter;
  mask.wrapS = mask.wrapT = THREE.ClampToEdgeWrapping;
  mask.needsUpdate = true;

  const xOf = (c: number) => -halfM + (c + 0.5) * step;
  const zOf = (r: number) => -halfM + (r + 0.5) * step; // row 0 = north = -z

  const groundAt = (x: number, z: number) => {
    const fc = Math.min(cols - 1.001, Math.max(0, (x + halfM) / step - 0.5));
    const fr = Math.min(rows - 1.001, Math.max(0, (z + halfM) / step - 0.5));
    const c = Math.floor(fc);
    const r = Math.floor(fr);
    const tx = fc - c;
    const tz = fr - r;
    const a = ft[r * cols + c];
    const b = ft[r * cols + c + 1];
    const d = ft[(r + 1) * cols + c];
    const e = ft[(r + 1) * cols + c + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + e * tx) * tz;
  };

  // Shoreline: marching squares on the signed field at 0.
  const shore: Segment[] = [];
  const lerp0 = (fa: number, fb: number) => fa / (fa - fb);
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const f00 = field[r * cols + c];
      const f01 = field[r * cols + c + 1];
      const f10 = field[(r + 1) * cols + c];
      const f11 = field[(r + 1) * cols + c + 1];
      const pts: [number, number][] = [];
      if (f00 > 0 !== f01 > 0)
        pts.push([xOf(c) + lerp0(f00, f01) * step, zOf(r)]);
      if (f01 > 0 !== f11 > 0)
        pts.push([xOf(c + 1), zOf(r) + lerp0(f01, f11) * step]);
      if (f10 > 0 !== f11 > 0)
        pts.push([xOf(c) + lerp0(f10, f11) * step, zOf(r + 1)]);
      if (f00 > 0 !== f10 > 0)
        pts.push([xOf(c), zOf(r) + lerp0(f00, f10) * step]);
      for (let k = 0; k + 1 < pts.length; k += 2) {
        shore.push({
          ax: pts[k][0],
          az: pts[k][1],
          bx: pts[k + 1][0],
          bz: pts[k + 1][1],
        });
      }
    }
  }

  let handle: Block["handle"] = null;
  let best = Infinity;
  for (const s of shore) {
    const mx = (s.ax + s.bx) / 2;
    const mz = (s.az + s.bz) / 2;
    const d = mx * mx + mz * mz;
    if (d < best) {
      best = d;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
      handle = {
        x: mx,
        z: mz,
        dx: (s.bx - s.ax) / len,
        dz: (s.bz - s.az) / len,
      };
    }
  }
  let bayPoint: Block["bayPoint"] = null;
  if (handle) {
    // Step away from land along the wall normal.
    const nx = -handle.dz;
    const nz = handle.dx;
    const fieldAt = (x: number, z: number) => groundAt(x, z) - SHORE_FT;
    const sign =
      fieldAt(handle.x + nx * 8, handle.z + nz * 8) <
      fieldAt(handle.x - nx * 8, handle.z - nz * 8)
        ? 1
        : -1;
    bayPoint = { x: handle.x + sign * nx * 18, z: handle.z + sign * nz * 18 };
  }

  const { merged, home } = buildBuildings(data, groundAt);

  return {
    cols,
    rows,
    step,
    extent: halfM - step / 2,
    halfM,
    ft,
    land,
    mask,
    shore,
    handle,
    bayPoint,
    buildings: merged,
    home,
    groundAt,
  };
}

/** Sutherland-Hodgman clip of a ring to the square |x|,|y| <= e. */
function clipSquare(ring: [number, number][], e: number): [number, number][] {
  let out = ring;
  const edges: [
    (p: [number, number]) => boolean,
    (a: [number, number], b: [number, number]) => [number, number],
  ][] = [
    [
      (p) => p[0] <= e,
      (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0])],
    ],
    [
      (p) => p[0] >= -e,
      (a, b) => [-e, a[1] + ((b[1] - a[1]) * (-e - a[0])) / (b[0] - a[0])],
    ],
    [
      (p) => p[1] <= e,
      (a, b) => [a[0] + ((b[0] - a[0]) * (e - a[1])) / (b[1] - a[1]), e],
    ],
    [
      (p) => p[1] >= -e,
      (a, b) => [a[0] + ((b[0] - a[0]) * (-e - a[1])) / (b[1] - a[1]), -e],
    ],
  ];
  for (const [inside, cut] of edges) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i];
      const b = src[(i + 1) % src.length];
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    if (out.length < 3) return [];
  }
  return out;
}

const area = (ring: [number, number][]) => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
};

const contains = (ring: [number, number][], x: number, y: number) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
};

function buildBuildings(
  data: BlockData,
  groundAt: (x: number, z: number) => number,
) {
  const e = data.halfM - data.ground.stepM / 2 - 0.5;
  const geos: THREE.BufferGeometry[] = [];
  let homeIdx = -1;
  let homeDist = Infinity;
  const tops: THREE.Vector3[] = [];

  for (const b of data.buildings) {
    let ring = b.ring.filter(
      (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]),
    );
    if (
      ring.length > 1 &&
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1]
    ) {
      ring = ring.slice(0, -1);
    }
    ring = clipSquare(ring, e);
    if (ring.length < 3) continue;
    const a = area(ring);
    if (Math.abs(a) < 4) continue;
    if (a < 0) ring = ring.slice().reverse();

    let cx = 0;
    let cy = 0;
    for (const [x, y] of ring) {
      cx += x;
      cy += y;
    }
    cx /= ring.length;
    cy /= ring.length;

    // Ground: world z = -north.
    let minFt = groundAt(cx, -cy);
    for (const [x, y] of ring) minFt = Math.min(minFt, groundAt(x, -y));
    const baseFt = groundAt(cx, -cy);
    const hM = b.heightM ?? (b.levels ? b.levels * 3.2 : 7);
    const bottom = yOf(minFt) - 0.5;
    const top = yOf(baseFt) + Math.max(2.5, hM) * BUILDING_VEX;

    const shape = new THREE.Shape(
      ring.map(([x, y]) => new THREE.Vector2(x, y)),
    );
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: top - bottom,
      bevelEnabled: false,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bottom, 0);
    g.deleteAttribute("uv");
    const idx = geos.length;
    geos.push(g);
    tops.push(new THREE.Vector3(cx, top, -cy));

    const d = contains(ring, 0, 0) ? -1 : cx * cx + cy * cy;
    if (d < homeDist) {
      homeDist = d;
      homeIdx = idx;
    }
  }

  const home =
    homeIdx >= 0
      ? { geometry: geos[homeIdx].clone(), top: tops[homeIdx] }
      : null;
  const merged = geos.length
    ? mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)))
    : null;
  geos.forEach((g) => g.dispose());
  return { merged, home };
}
