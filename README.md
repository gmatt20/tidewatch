# TideWatch 🌊

**What will the king tide do to YOUR street?**

TideWatch lets a Newport Beach resident enter their address and see how the Christmas-week king tide (**Dec 22–26, 2026**) compares to their street's elevation and nearby seawall, along with a sourced, deadline-driven action plan.

Built in one day at **Claude x Tavily Build Day** for the **"Ready for Anything"** track.

---

## How it works

1. **Locate:** geocode the address (US Census Geocoder, Nominatim as fallback).
2. **Measure:** get the street's ground elevation in NAVD88 feet from USGS EPQS.
3. **Predict:** fetch NOAA tide predictions (6-minute and high/low) for Newport Bay Entrance, then convert MLLW to NAVD88 using NOAA's published station datums. The offset is looked up, not hardcoded.
4. **Adjust:** add how far Newport Harbor has been running above predictions. This gives an *expected* and a *worst-case* height for each day's peak (see [Water levels and risk](#water-levels-and-risk)).
5. **Compare:** check the highest expected peak against the street and assign a risk level of `high`, `watch` or `low`.
6. **Research:** Claude, using Tavily search and extract, looks for current sandbag locations, closures, city king-tide guidance, and neighborhood-specific news on trusted sources (newportbeachca.gov, weather.gov, ocalerts.org, local news).
7. **Brief:** Claude writes a summary, an action checklist with deadlines and sources, and a list of resources. The output is validated against a shared zod schema. **All numbers come from our computed data, never from the model.**

### Water levels and risk

All heights are feet NAVD88.

| Level | How it is calculated |
| --- | --- |
| Predicted | NOAA's tide prediction |
| Expected | Predicted + the harbor offset |
| Worst case | Predicted + 22 inches, the [city's El Niño scenario](https://www.newportbeachca.gov/trending/community-issues/el-ni-o) |

**The harbor offset** is the average gap between each day's highest measured water and highest predicted tide over the last 7 full days. Measurements come from the [BYBC1 harbor gauge](https://mesonet.agron.iastate.edu/sites/site.php?station=BYBC1&network=CA_DCP), because the NOAA station closed in 1994 and only has predictions. If fewer than 3 days have enough readings, we use 1.15 ft, measured Dec 5–11, 2026.

**The risk level** uses the highest expected peak:

- `high`: it reaches the street
- `watch`: it comes within 1 ft of the street, it reaches the seawall, or the worst case reaches the street
- `low`: everything else

**A seawall never lowers the risk level.** Wall heights are approximate or unknown, and water can also come up through drains and gaps.

## Features

- Hero section with address input and demo chips: Balboa Island, Balboa Peninsula, and Corona del Mar bluffs (a high-ground control)
- Loading state that steps through the agent's progress
- Briefing view with a risk badge, summary, SVG tide chart (with street and seawall reference lines), action checklist with source chips, resources, and active NWS alerts
- **3D flood diorama** (react-three-fiber) with a street block, seawall, house, and animated water. Includes a time slider across Dec 22–26 and a "Jump to peak" button. The wall turns red when the tide goes over it.
- Cached demo briefings so the demo never depends on a live API call

## Tech stack

- **Next.js** (App Router, TypeScript, Tailwind)
- **Vercel AI SDK v6** (`ai`) + `@ai-sdk/anthropic` (Claude, through UCI's ZotGPT Gateway or directly). Stay on v6: `@tavily/ai-sdk` does not support v7.
- **`@tavily/ai-sdk`** for web search and extraction
- **zod** for the shared `Briefing` contract
- **three**, `@react-three/fiber`, `@react-three/drei` for the 3D scene

### Data sources

| Data | Source |
| --- | --- |
| Geocoding | US Census Geocoder (fallback: OpenStreetMap Nominatim) |
| Elevation | USGS Elevation Point Query Service |
| Tides + datums | NOAA CO-OPS, Newport Bay Entrance (station 9410580) |
| Harbor water level | BYBC1 gauge, through the Iowa Environmental Mesonet |
| Alerts | National Weather Service (`api.weather.gov`) |
| Seawall heights | Approximate values from City of Newport Beach seawall documents (hardcoded lookup) |
| Local guidance | Tavily search over city, NWS, OC Alerts, and local news |

## Project structure

```
app/
  page.tsx                 # UI: hero, loading, briefing view
  api/briefing/route.ts    # POST {address} -> Briefing (agent)
components/
  FloodScene.tsx           # 3D diorama (next/dynamic, ssr: false)
lib/
  types.ts                 # Briefing zod schema + TS type (shared contract)
  mock.ts                  # MOCK Balboa Island briefing for UI dev
  briefing.ts              # runs every step for one address
  risk.ts                  # risk level rules
  agent/                   # research, brief writer, template fallback
  tools/                   # geocode, elevation, tides, datums, offset, alerts, seawall
data/cache/                # pre-cached briefings ({slug}.json)
scripts/cache-demos.ts     # regenerates data/cache/
```

## Getting started

```bash
npm install
cp .env.example .env.local   # add your keys
npm run dev
```

Open http://localhost:3000.

### Developer setup

**Tavily CLI and Agent Skills** (optional, lets Claude Code search the web and use the Tavily SDK docs):

```bash
npm install -g @tavily/cli
tvly init --agent claude-code --yes --skip-auth   # installs skills + MCP server
tvly login                                         # optional: sign in for your account's limits
```

Restart Claude Code afterwards so it loads the skills.

**Design:** the UI follows [`DESIGN.md`](DESIGN.md), a design reference adapted from [voltagent/awesome-design-md](https://github.com/voltagent/awesome-design-md) (Mercury). Use its colors, type, spacing, and component rules with TideWatch's own branding, and use Inter in place of the proprietary fonts.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `ZOTGPT_API_KEY` | Claude through UCI's [ZotGPT Gateway](https://zotgpt.uci.edu/services/gateway/). Used first if set |
| `ZOTGPT_MODEL` | Optional. Another Claude model from the gateway's Model Catalog (default: Claude Sonnet 5) |
| `ANTHROPIC_API_KEY` | Claude directly from Anthropic (Claude Sonnet 5.5), if there is no ZotGPT key |
| `TAVILY_API_KEY` | Tavily search/extract |

### API

```bash
curl -X POST http://localhost:3000/api/briefing \
  -H 'Content-Type: application/json' \
  -d '{"address": "123 Marine Ave, Newport Beach, CA 92662"}'

# Serve a pre-cached briefing (demo-safe)
curl -X POST 'http://localhost:3000/api/briefing?cached=1' ...
```

If Tavily or Claude fails, the route still returns the computed tide and elevation numbers with a generic action list.

### Demo cache

```bash
npm run cache:demos   # needs a Claude key and the Tavily key in .env.local
```

This builds a live briefing for each of the three demo addresses and saves it in `data/cache/`. A briefing with missing parts is not saved, so the last good file stays. Run it again on the morning of the demo, then open every link it prints and check that the page supports the text.

The addresses in `scripts/cache-demos.ts` must match the demo chips in the UI, or the cached files are never used.

## Team

| Role | Owns |
| --- | --- |
| **Frontend / 3D** (Matthew) | Project setup, shared types and mock, UI, SVG tide chart, 3D flood scene |
| **Backend / Agent** | Data tools (geocode, elevation, tides, datums, alerts, seawall), Claude + Tavily agent, caching and fallbacks |

The two halves meet at `lib/types.ts`. Changes to the `Briefing` schema need a heads-up to the other person.

## Caveats

- Seawall heights are **approximate** and come from a neighborhood-level lookup. The city raised many seawalls in 2026, so actual walls may be higher.
- USGS elevation is a point estimate for ground level, not the elevation of your doorstep or garage.
- Tide predictions are astronomical only. Storm surge, wind, and rain can push water higher.
- This is a hackathon prototype, **not an official emergency tool**. Always follow guidance from the City of Newport Beach and the NWS.
