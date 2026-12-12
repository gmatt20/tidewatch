# TideWatch

See README.md for what the app does, the project structure, and who owns what.

## Shared contract

`lib/types.ts` (the `Briefing` zod schema) is shared between the UI and the API. Don't change it without telling the other teammate.

## Design

Build all UI from the "TideWatch art direction" note at the top of `DESIGN.md` (below its frontmatter). It overrides the Mercury analysis in the rest of that file:

- Black void canvas. The UI is grayscale hairlines; only water (`water`, `water-deep`) and flooding (`flood`) carry color.
- 0 px radius, 1 px hairline borders, ghost buttons, no shadows or glows on UI chrome.
- Unbounded (`font-display`) uppercase with wide tracking for labels and headings; Inter (`font-sans`) at light weights for body text.
- Inform through interaction: the 3D scenes and controls in `components/experience/` share one store (`store.tsx`). Read it in `useFrame` for 3D, and with `useExperience` for React UI.
- Brand everything as TideWatch.

## Tavily

The Tavily CLI and skills are set up with:

```bash
npm install -g @tavily/cli
tvly init --agent claude-code --yes --skip-auth
tvly login   # optional
```

Use the `tavily-search` skill to look things up on the web, and the `tavily-sdk` skill when writing the Tavily integration in `app/api/briefing/route.ts`.
