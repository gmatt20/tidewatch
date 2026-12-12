# TideWatch

See README.md for what the app does, the project structure, and who owns what.

## Shared contract

`lib/types.ts` (the `Briefing` zod schema) is shared between the UI and the API. Don't change it without telling the other teammate.

## Design

Build all UI from `DESIGN.md` (adapted from awesome-design-md's Mercury reference):

- Use its color, typography, spacing, and radius tokens exactly. Define them as CSS variables / Tailwind theme values.
- One solid indigo (`primary`) button per view. Secondary actions are translucent pills.
- Light font weights (body 360–400, UI 420, headings 480, never above 500). Use Inter in place of arcadia.
- Separate cards with fill color, not borders or heavy shadows.
- Night (`night`) hero, nav, and footer; light canvas for the briefing view.
- Brand everything as TideWatch. Never use Mercury's name, logo, or copy.

## Tavily

The Tavily CLI and skills are set up with:

```bash
npm install -g @tavily/cli
tvly init --agent claude-code --yes --skip-auth
tvly login   # optional
```

Use the `tavily-search` skill to look things up on the web, and the `tavily-sdk` skill when writing the Tavily integration in `app/api/briefing/route.ts`.
