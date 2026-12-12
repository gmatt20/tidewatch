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
  hairline: "#9cb4e8",
  waterDeep: "#1b2380",
  waterGlow: "#56e0ff",
  floodGlow: "#7fe9ff",
  concrete: "#3c3a4a",
  wallHot: "#c2413b",
  wallHotEmissive: "#ff2e1f",
  soilDeep: "#141019",
  soil: "#231c2d",
  fill: "#332b3f",
  sand: "#3b3350",
  sandTop: "#5a5070",
  asphalt: "#1b1a24",
  sidewalk: "#5d5b6b",
  lawn: "#2f4a45",
  base: "#08080c",
  siding: "#d7d4ea",
  trim: "#f4f3fb",
  roof: "#554e7b",
  windowDark: "#1e1a2c",
  windowGlow: "#ffbe73",
  car: "#d98b7e",
  palmTrunk: "#6d5c52",
  palmLeaf: "#4f8f78",
  moon: "#8ea2ff",
  sunLow: "#ff9155",
  sunHigh: "#fff1dc",
  rim: "#7f8cff",
} as const;
