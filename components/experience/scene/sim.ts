/**
 * Per-frame simulation shared by every scene part. One FrameDriver updates it
 * first each frame (useFrame priority -1); the rest only read it. Nothing here
 * triggers a React render.
 */
import * as THREE from "three";
import { createContext, useContext, type RefObject } from "react";
import type { ExperienceStore } from "../store";
import { sunElevationDeg } from "../model";
import { COLORS } from "./constants";

/** Critically damped spring state. */
export type Spring = { x: number; v: number; init: boolean };

const spring = (): Spring => ({ x: 0, v: 0, init: false });

/** Implicit-Euler critically damped spring: stable for any dt, no overshoot. */
export function stepSpring(s: Spring, target: number, omega: number, dt: number): number {
  if (!s.init) {
    s.x = target;
    s.v = 0;
    s.init = true;
    return s.x;
  }
  const f = 1 + 2 * dt * omega;
  const hoo = dt * omega * omega;
  const hhoo = dt * hoo;
  const detInv = 1 / (f + hhoo);
  const x = (f * s.x + dt * s.v + hhoo * target) * detInv;
  const v = (s.v + hoo * (target - s.x)) * detInv;
  s.x = x;
  s.v = v;
  return x;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type Sim = {
  time: number;
  reduced: boolean;
  streetFt: number;
  /** Eased water level, ft NAVD88. */
  level: Spring;
  /** Eased wall top, ft NAVD88 (meaningless when hasWall is false). */
  wall: Spring;
  hasWall: boolean;
  /** Eased street-side flood level, ft NAVD88. */
  flood: Spring;
  /** 0..1, how hard water is pouring over the wall right now. */
  spill: number;
  /** 0..1, smoothed "water is above the wall". */
  overWall: number;
  sunElevDeg: number;
  day: number;
  keyColor: THREE.Color;
  keyDir: THREE.Vector3;
  keyIntensity: number;
  ambient: number;
  windowGlow: number;
  starOpacity: number;
  /** Set while the wall handle is being dragged. */
  dragging: boolean;
  lastInteraction: number;
};

export function createSim(streetFt: number): Sim {
  return {
    time: 0,
    reduced: false,
    streetFt,
    level: spring(),
    wall: spring(),
    hasWall: true,
    flood: spring(),
    spill: 0,
    overWall: 0,
    sunElevDeg: 0,
    day: 0,
    keyColor: new THREE.Color(),
    keyDir: new THREE.Vector3(0, 1, 0),
    keyIntensity: 1,
    ambient: 0.2,
    windowGlow: 1,
    starOpacity: 1,
    dragging: false,
    lastInteraction: -Infinity,
  };
}

const moonColor = new THREE.Color(COLORS.moon);
const sunLow = new THREE.Color(COLORS.sunLow);
const sunHigh = new THREE.Color(COLORS.sunHigh);
const sunColor = new THREE.Color();
const sunDir = new THREE.Vector3();
const moonDir = new THREE.Vector3(0.45, 0.85, 0.5).normalize();

export function stepSim(sim: Sim, store: ExperienceStore, dt: number, reduced: boolean) {
  const s = store.getState();
  const b = store.briefing;
  sim.time += dt;
  sim.reduced = reduced;
  const street = b.elevation.streetFt;
  sim.streetFt = street;

  // Water: eased toward the store's level so scrubbing feels fluid.
  const target = store.levelAt(s.tMs, s);
  const level = stepSpring(sim.level, target, 7, dt);

  sim.hasWall = s.wallFt !== null;
  const wall = s.wallFt !== null ? stepSpring(sim.wall, s.wallFt, 16, dt) : street;
  const barrier = sim.hasWall ? wall : street;
  const over = level - barrier;

  // Street side: fills toward the water level while it pours over, then
  // drains slowly (water gets trapped behind the wall).
  const flooding = over > 0;
  const floodTarget = flooding ? level : street - 0.4;
  const prevFlood = sim.flood.init ? sim.flood.x : street - 0.4;
  const omega = flooding ? (floodTarget > prevFlood ? 2.2 : 5) : 0.9;
  stepSpring(sim.flood, floodTarget, omega, dt);
  if (sim.flood.x > level) sim.flood.x = level;

  const k = 1 - Math.exp(-dt * 6);
  sim.spill += (Math.min(1, Math.max(0, over * 2.5)) - sim.spill) * k;
  sim.overWall += ((sim.hasWall && over > 0 ? 1 : 0) - sim.overWall) * k;

  // Light follows the real sun at the address.
  const elev = sunElevationDeg(s.tMs, b.location.lat, b.location.lon);
  sim.sunElevDeg = elev;
  const day = smoothstep(-6, 6, elev);
  sim.day = day;
  sunColor.copy(sunLow).lerp(sunHigh, smoothstep(4, 35, elev));
  sim.keyColor.copy(moonColor).lerp(sunColor, day);
  sim.keyIntensity = 0.9 + day * 2.1;

  const solarHour = (((s.tMs / 3_600_000 + b.location.lon / 15) % 24) + 24) % 24;
  const phi = ((solarHour - 12) / 12) * Math.PI; // morning < 0: light from the bay side
  const rad = Math.PI / 180;
  sunDir.set(Math.sin(phi) * 0.95, Math.max(Math.sin(elev * rad), 0) + 0.18, 0.7).normalize();
  sim.keyDir.copy(moonDir).lerp(sunDir, day).normalize();

  sim.ambient = 0.14 + day * 0.22;
  sim.windowGlow = 0.12 + 0.88 * (1 - smoothstep(-4, 9, elev));
  sim.starOpacity = 0.2 + 0.8 * (1 - day);
}

export const SimContext = createContext<RefObject<Sim> | null>(null);

export function useSim(): RefObject<Sim> {
  const ref = useContext(SimContext);
  if (!ref) throw new Error("useSim must be used inside <FloodScene>");
  return ref;
}
