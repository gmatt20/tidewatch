# TideWatch 🌊

**What will the king tide do to YOUR street?**

TideWatch lets a Newport Beach resident enter their address and see how the Christmas-week king tide (**Dec 22–26, 2026**) compares to their street's elevation and nearby seawall, along with a sourced, deadline-driven action plan.

Built in one day at **Claude x Tavily Build Day** for the **"Ready for Anything"** track.

---

## How it works

1. **Locate:** geocode the address (US Census Geocoder, Nominatim as fallback).
2. **Measure:** get the street's ground elevation in NAVD88 feet from USGS EPQS.
3. **Predict:** fetch NOAA tide predictions (6-minute and high/low) for Newport Bay Entrance, then convert MLLW to NAVD88 using NOAA's published station datums. The offset is looked up, not hardcoded.
4. **Compare:** check every peak against the street elevation and the approximate seawall height, then assign a risk level:
   - `high`: a peak tide reaches or exceeds the street or wall
   - `watch`: a peak comes within 1 ft
   - `low`: everything else
5. **Research:** Claude, using Tavily search and extract, looks for current sandbag locations, closures, city king-tide guidance, and neighborhood-specific news on trusted sources (newportbeachca.gov, weather.gov, ocalerts.org, local news).
6. **Brief:** Claude writes a summary, an action checklist with deadlines and sources, and a list of resources. The output is validated against a shared zod schema. **All numbers come from our computed data, never from the model.**

## Features

- Hero section with address input and demo chips: Balboa Island, Balboa Peninsula, and Corona del Mar bluffs (a high-ground control)
- Loading state that steps through the agent's progress
- Briefing view with a risk badge, summary, SVG tide chart (with street and seawall reference lines), action checklist with source chips, resources, and active NWS alerts
- **3D flood diorama** (react-three-fiber) with a street block, seawall, house, and animated water. Includes a time slider across Dec 22–26 and a "Jump to peak" button. The wall turns red when the tide goes over it.
- Cached demo briefings so the demo never depends on a live API call

## Tech stack

- **Next.js** (App Router, TypeScript, Tailwind)
- **Vercel AI SDK** + `@ai-sdk/anthropic` (Claude Sonnet 5.5)
- **`@tavily/ai-sdk`** for web search and extraction
- **zod** for the shared `Briefing` contract
- **three**, `@react-three/fiber`, `@react-three/drei` for the 3D scene

### Data sources

| Data | Source |
| --- | --- |
| Geocoding | US Census Geocoder (fallback: OpenStreetMap Nominatim) |
| Elevation | USGS Elevation Point Query Service |
| Tides + datums | NOAA CO-OPS, Newport Bay Entrance (station 9410580) |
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
  tools/                   # geocode, elevation, tides, datums, alerts, seawall
data/cache/                # pre-cached briefings ({slug}.json)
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
| `ANTHROPIC_API_KEY` | Claude API access |
| `TAVILY_API_KEY` | Tavily search/extract |

### API

```bash
curl -X POST http://localhost:3000/api/briefing \
  -H 'Content-Type: application/json' \
  -d '{"address": "123 Marine Ave, Newport Beach, CA"}'

# Serve a pre-cached briefing (demo-safe)
curl -X POST 'http://localhost:3000/api/briefing?cached=1' ...
```

If Tavily or Claude fails, the route still returns the computed tide and elevation numbers with a generic action list.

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
