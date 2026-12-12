// Fetches OpenStreetMap building footprints over the city terrain's bbox and
// reduces each to an oriented box for the city scene:
// public/terrain/buildings.json = { boxes: [cx, cy, w, d, angle, heightFt] per building }.
// cx/cy are in terrain cells (column, row from the north-west corner); w/d in cells.
//
//   node scripts/build-city-buildings.mjs   (after scripts/build-terrain.mjs)
import { readFile, writeFile } from "node:fs/promises";

const UA = "TideWatch hackathon prototype (github.com/gmatt20/tidewatch)";
const terrain = JSON.parse(await readFile("public/terrain/newport.json", "utf8").catch(() => "null")) ?? {
  bbox: { west: -117.935, east: -117.845, south: 33.585, north: 33.635 },
  cols: 180,
  rows: 120,
};
const { bbox, cols, rows } = terrain;

const TILES_X = 4;
const TILES_Y = 3;

async function fetchTile(south, west, north, east) {
  const q = `[out:json][timeout:120];way["building"](${south},${west},${north},${east});out geom tags;`;
  for (let i = 1; ; i++) {
    try {
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!res.ok) throw new Error(`overpass ${res.status}`);
      return (await res.json()).elements;
    } catch (err) {
      if (i >= 8) throw err;
      console.warn(`  retry ${i}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 8000 * i));
    }
  }
}

// Tiles keep each Overpass request small enough to avoid 502s. Ways that cross
// a tile edge come back twice, so dedupe by id.
const byId = new Map();
for (let ty = 0; ty < TILES_Y; ty++) {
  for (let tx = 0; tx < TILES_X; tx++) {
    const west = bbox.west + ((bbox.east - bbox.west) * tx) / TILES_X;
    const east = bbox.west + ((bbox.east - bbox.west) * (tx + 1)) / TILES_X;
    const south = bbox.south + ((bbox.north - bbox.south) * ty) / TILES_Y;
    const north = bbox.south + ((bbox.north - bbox.south) * (ty + 1)) / TILES_Y;
    const els = await fetchTile(south, west, north, east);
    for (const e of els) byId.set(e.id, e);
    console.log(`tile ${ty * TILES_X + tx + 1}/${TILES_X * TILES_Y}: ${els.length} ways (${byId.size} total)`);
  }
}
const json = { elements: [...byId.values()] };

const toCell = (lon, lat) => [
  ((lon - bbox.west) / (bbox.east - bbox.west)) * cols,
  ((bbox.north - lat) / (bbox.north - bbox.south)) * rows,
];
const cellM = ((bbox.east - bbox.west) * 111_320 * Math.cos((33.61 * Math.PI) / 180)) / cols;

/** Minimum-area rectangle over the hull's edge directions. */
function orientedBox(pts) {
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const a = Math.atan2(y1 - y0, x1 - x0);
    const c = Math.cos(a);
    const s = Math.sin(a);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of pts) {
      const u = x * c + y * s;
      const v = -x * s + y * c;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (!best || area < best.area) {
      const cu = (minU + maxU) / 2;
      const cv = (minV + maxV) / 2;
      best = { area, cx: cu * c - cv * s, cy: cu * s + cv * c, w: maxU - minU, d: maxV - minV, a };
    }
  }
  return best;
}

const boxes = [];
for (const e of json.elements) {
  if (e.type !== "way" || !e.geometry || e.geometry.length < 4) continue;
  const pts = e.geometry.map((p) => toCell(p.lon, p.lat));
  const box = orientedBox(pts);
  if (!box || box.w <= 0 || box.d <= 0) continue;
  if (box.cx < 0 || box.cy < 0 || box.cx > cols || box.cy > rows) continue;
  const t = e.tags ?? {};
  const levels = Number.parseFloat(t["building:levels"]);
  const heightM = Number.parseFloat(t.height);
  const m = Number.isFinite(heightM) ? heightM : Number.isFinite(levels) ? levels * 3.2 : 7;
  const r = (v, k = 100) => Math.round(v * k) / k;
  boxes.push(r(box.cx), r(box.cy), r(Math.max(box.w, 0.05)), r(Math.max(box.d, 0.05)), r(box.a, 1000), r(m * 3.28084, 10));
}

await writeFile(
  "public/terrain/buildings.json",
  JSON.stringify({ source: "OpenStreetMap contributors (ODbL)", cellM: Math.round(cellM * 10) / 10, stride: 6, boxes }),
);
console.log(`Wrote ${boxes.length / 6} buildings to public/terrain/buildings.json`);
