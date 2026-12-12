// Builds a real 3D "block" for each demo address: OpenStreetMap building
// footprints plus a USGS 3DEP ground-height grid, saved to public/blocks/{id}.json.
//
//   node scripts/build-blocks.mjs
//
// Coordinates are meters east (x) and north (y) of the address. Heights are feet NAVD88.
import { mkdir, writeFile } from "node:fs/promises";

const DEMOS = [
  { id: "balboa-island", lat: 33.604785, lon: -117.889857 },
  { id: "balboa-peninsula", lat: 33.602573, lon: -117.900896 },
  { id: "corona-del-mar", lat: 33.595296, lon: -117.87695 },
];
const HALF_M = 150; // block is 300 m square
const STEP_M = 5; // ground grid spacing
const BATCH = 200;
const UA = "TideWatch hackathon prototype (github.com/gmatt20/tidewatch)";
const M_TO_FT = 3.28084;

const mPerDegLat = 111_320;
const mPerDegLon = (lat) => 111_320 * Math.cos((lat * Math.PI) / 180);

async function retry(fn, label, tries = 6) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries) throw err;
      console.warn(`  ${label} retry ${i}: ${String(err.message).slice(0, 80)}`);
      await new Promise((r) => setTimeout(r, 4000 * i));
    }
  }
}

async function buildings({ lat, lon }) {
  const r = Math.ceil(HALF_M * Math.SQRT2);
  const q = `[out:json][timeout:90];way["building"](around:${r},${lat},${lon});out geom tags;`;
  const json = await retry(async () => {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: q }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`overpass ${res.status}`);
    return res.json();
  }, "overpass");

  const kx = mPerDegLon(lat);
  return json.elements
    .filter((e) => e.type === "way" && e.geometry?.length >= 4)
    .map((e) => {
      const ring = e.geometry.map((p) => [+((p.lon - lon) * kx).toFixed(2), +((p.lat - lat) * mPerDegLat).toFixed(2)]);
      const t = e.tags ?? {};
      const levels = Number.parseFloat(t["building:levels"]);
      const height = Number.parseFloat(t.height);
      return {
        ring,
        levels: Number.isFinite(levels) ? levels : null,
        heightM: Number.isFinite(height) ? height : null,
        kind: t.building === "yes" ? null : t.building,
      };
    })
    .filter((b) => b.ring.some(([x, y]) => Math.abs(x) <= HALF_M && Math.abs(y) <= HALF_M));
}

async function ground({ lat, lon }) {
  const n = Math.round((2 * HALF_M) / STEP_M);
  const kx = mPerDegLon(lat);
  const points = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const x = -HALF_M + (c + 0.5) * STEP_M;
      const y = HALF_M - (r + 0.5) * STEP_M;
      points.push([+(lon + x / kx).toFixed(7), +(lat + y / mPerDegLat).toFixed(7)]);
    }
  }
  const out = [];
  for (let i = 0; i < points.length; i += BATCH) {
    const batch = points.slice(i, i + BATCH);
    const values = await retry(async () => {
      const qs = new URLSearchParams({
        geometry: JSON.stringify({ points: batch, spatialReference: { wkid: 4326 } }),
        geometryType: "esriGeometryMultipoint",
        returnFirstValueOnly: "true",
        f: "json",
      });
      const res = await fetch(
        `https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples?${qs}`,
        { signal: AbortSignal.timeout(120_000) },
      );
      const json = await res.json();
      if (!Array.isArray(json.samples)) throw new Error("no samples");
      const vals = new Array(batch.length).fill(null);
      for (const s of json.samples) {
        const v = Number(s.value);
        vals[s.locationId] = Number.isFinite(v) ? Math.round(v * M_TO_FT * 10) / 10 : null;
      }
      return vals;
    }, "usgs");
    out.push(...values);
    process.stdout.write(`  ground ${Math.min(i + BATCH, points.length)}/${points.length}\r`);
  }
  console.log();
  return { cols: n, rows: n, stepM: STEP_M, elevFt: out };
}

await mkdir("public/blocks", { recursive: true });
for (const demo of DEMOS) {
  console.log(demo.id);
  const b = await buildings(demo);
  console.log(`  ${b.length} buildings`);
  const g = await ground(demo);
  await writeFile(
    `public/blocks/${demo.id}.json`,
    JSON.stringify({
      sources: ["OpenStreetMap contributors (ODbL)", "USGS 3DEP bare-earth DEM"],
      center: { lat: demo.lat, lon: demo.lon },
      halfM: HALF_M,
      ground: g,
      buildings: b,
    }),
  );
  console.log(`  wrote public/blocks/${demo.id}.json`);
}
