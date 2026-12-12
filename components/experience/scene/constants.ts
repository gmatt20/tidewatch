/**
 * Scene units: 1 unit = 1 ft horizontally. Elevations are exaggerated by
 * VSCALE so a few inches of water read clearly. Props (cottage, car, palms)
 * are scaled uniformly by the same factor, so water depth against a tire or a
 * doorstep stays true to life.
 */
export const VSCALE = 2;
export const PROP_SCALE = VSCALE;

/** Feet NAVD88 to local scene y. */
export const yFt = (ft: number) => ft * VSCALE;
/** Local scene y to feet NAVD88. */
export const ftY = (y: number) => y / VSCALE;

/** Cross-section layout (local x/z in feet). The bay is on -x, land on +x. */
export const LAYOUT = {
  bayX0: -30,
  wallX0: 0,
  wallX1: 2,
  walkX1: 8,
  streetX1: 32,
  lotX1: 60,
  z0: -18,
  z1: 18,
  /** Bottom of the diorama block, ft NAVD88. */
  baseFt: -8,
  /** Top of the sand under the bay, ft NAVD88. */
  bayFloorFt: -5,
  /** How far the sidewalk / lot sit above the street, ft. */
  walkAboveStreetFt: 0.5,
  lotAboveStreetFt: 0.9,
} as const;

/** Moves the diorama so it sits roughly centered on the world origin. */
export const ROOT_OFFSET: [number, number, number] = [-15, -6, 0];

/** Reflective floor, local y. */
export const FLOOR_Y = yFt(LAYOUT.baseFt) - 16;

/** Allowed range for the draggable wall, relative to the street. */
export const WALL_MIN_BELOW_STREET = 1;
export const WALL_MAX_ABOVE_STREET = 6;

export const COLORS = {
  void: "#000000",
  hairline: "#ffffff",
  waterDeep: "#1b2380",
  waterGlow: "#56e0ff",
  floodGlow: "#7fe9ff",
  concrete: "#55555e",
  wallHot: "#c2413b",
  wallHotEmissive: "#ff2e1f",
  soilDeep: "#08080a",
  soil: "#111114",
  fill: "#18181c",
  sand: "#1f1f25",
  sandTop: "#2c2c33",
  asphalt: "#121215",
  sidewalk: "#4a4a52",
  lawn: "#1c2420",
  base: "#050506",
  siding: "#ecebf2",
  trim: "#f4f3fb",
  roof: "#2b2b33",
  windowDark: "#1e1a2c",
  windowGlow: "#ffbe73",
  car: "#b9bdc6",
  palmTrunk: "#3b3733",
  palmLeaf: "#3a5a4e",
  moon: "#8ea2ff",
  sunLow: "#ff9155",
  sunHigh: "#fff1dc",
  rim: "#7f8cff",
} as const;
