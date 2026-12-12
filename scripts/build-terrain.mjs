// Samples USGS 3DEP bare-earth elevation on a grid over Newport Bay and writes
// public/terrain/newport.json for the city scene. Heights are feet NAVD88.
//
//   node scripts/build-terrain.mjs
//
// Run once; the output is committed so the page never calls USGS.
import { mkdir, writeFile } from "node:fs/promises";

const ENDPOINT = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples";
const BBOX = { west: -117.935, east: -117.845, south: 33.585, north: 33.635 };
const COLS = 180;
const ROWS = Math.round(
  (COLS * (BBOX.north - BBOX.south)) / ((BBOX.east - BBOX.west) * Math.cos((33.61 * Math.PI) / 180)),
);
const BATCH = 200;
const CONCURRENCY = 1;
const M_TO_FT = 3.28084;

const points = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const lon = BBOX.west + ((c + 0.5) / COLS) * (BBOX.east - BBOX.west);
    const lat = BBOX.north - ((r + 0.5) / ROWS) * (BBOX.north - BBOX.south);
    points.push([+lon.toFixed(6), +lat.toFixed(6)]);
  }
}

async function sample(batch, attempt = 1) {
  const body = new URLSearchParams({
    geometry: JSON.stringify({ points: batch, spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryMultipoint",
    returnFirstValueOnly: "true",
    f: "json",
  });
  try {
    const res = await fetch(`${ENDPOINT}?${body}`, { signal: AbortSignal.timeout(120_000) });
    const json = await res.json();
    if (!Array.isArray(json.samples)) throw new Error(JSON.stringify(json).slice(0, 200));
    const out = new Array(batch.length).fill(null);
    for (const s of json.samples) {
      const v = Number(s.value);
      out[s.locationId] = Number.isFinite(v) ? Math.round(v * M_TO_FT * 10) / 10 : null;
    }
    return out;
  } catch (err) {
    if (attempt >= 6) throw err;
    console.warn(`  retry ${attempt}: ${err.message}`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
    return sample(batch, attempt + 1);
  }
}

console.log(`Sampling ${COLS}×${ROWS} = ${points.length} points in ${Math.ceil(points.length / BATCH)} batches`);
const batches = [];
for (let i = 0; i < points.length; i += BATCH) batches.push(points.slice(i, i + BATCH));
const results = new Array(batches.length);
let next = 0;
let done = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < batches.length) {
      const i = next++;
      results[i] = await sample(batches[i]);
      if (++done % 10 === 0 || done === batches.length) console.log(`  ${done}/${batches.length} batches`);
    }
  }),
);
const elevFt = results.flat();

const known = elevFt.filter((v) => v !== null);
console.log(`min ${Math.min(...known)} ft, max ${Math.max(...known)} ft, missing ${elevFt.length - known.length}`);

await mkdir("public/terrain", { recursive: true });
await writeFile(
  "public/terrain/newport.json",
  JSON.stringify({
    source: "USGS 3DEP bare-earth DEM via elevation.nationalmap.gov getSamples",
    datum: "NAVD88",
    units: "ft",
    bbox: BBOX,
    cols: COLS,
    rows: ROWS,
    elevFt,
  }),
);
console.log("Wrote public/terrain/newport.json");
