/**
 * Stand-ins for the slow or networked steps of `buildBriefing`. A test file
 * mocks these modules with `vi.mock(...)`, then calls `stubSteps()`.
 */
import { vi } from "vitest";
import { composeBrief } from "@/lib/agent/compose";
import { researchLocal } from "@/lib/agent/research";
import { mockBriefing } from "@/lib/mock";
import { getAlerts } from "@/lib/tools/alerts";
import { getStreetElevation } from "@/lib/tools/elevation";
import { geocode } from "@/lib/tools/geocode";
import { getTides } from "@/lib/tools/tides";
import type { Alert, Research } from "@/lib/types";

export const ADDRESS = "123 Marine Ave, Newport Beach, CA";

export const ALERT: Alert = {
  event: "Coastal Flood Advisory",
  headline: "Coastal Flood Advisory issued December 21",
  severity: "Minor",
  onset: "2026-12-22T06:00:00-08:00",
  ends: "2026-12-26T12:00:00-08:00",
  url: "https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.example",
};

export const RESEARCH: Research = {
  findings: [
    {
      claim: "Free prefilled sandbags are at 592 Superior Ave.",
      sourceUrl: "https://www.newportbeachca.gov/trending/community-issues/el-ni-o",
    },
  ],
  sources: [{ title: "City sandbag page", url: "https://www.newportbeachca.gov/trending/community-issues/el-ni-o" }],
  resources: [],
};

export const BRIEF = {
  summary: mockBriefing.summary,
  actions: mockBriefing.actions,
  resources: mockBriefing.resources,
};

export const steps = {
  geocode: vi.mocked(geocode),
  elevation: vi.mocked(getStreetElevation),
  tides: vi.mocked(getTides),
  alerts: vi.mocked(getAlerts),
  research: vi.mocked(researchLocal),
  compose: vi.mocked(composeBrief),
};

/** Every step succeeds with the Balboa Island numbers from the mock. */
export function stubSteps() {
  const { location, elevation, tides } = structuredClone(mockBriefing);
  steps.geocode.mockResolvedValue({ ...location, input: ADDRESS });
  steps.elevation.mockResolvedValue(elevation);
  steps.tides.mockResolvedValue(tides);
  steps.alerts.mockResolvedValue([ALERT]);
  steps.research.mockResolvedValue(RESEARCH);
  steps.compose.mockResolvedValue(structuredClone(BRIEF));
}
