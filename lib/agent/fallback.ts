import { againstStreet, formatClock, formatDay, formatFt, toPacificIso } from "../format";
import { BERM_NOTICE, EL_NINO_PAGE, FLOOD_STEPS, KING_TIDE_NOTICE } from "../sources";
import type { Action, Brief, Facts, Peak, Resource } from "../types";

export const ESSENTIAL_RESOURCES: Resource[] = [
  {
    name: "Newport Beach Municipal Operations",
    detail: "Sandbag availability and questions",
    url: EL_NINO_PAGE.url,
    phone: "949-644-3055",
  },
  {
    name: "Newport Notified",
    detail: "City emergency alerts",
    url: "https://www.nbpd.org/what-s-new/newport-notified",
    phone: null,
  },
  {
    name: "National Weather Service San Diego",
    detail: "Official forecasts and coastal flood warnings",
    url: "https://www.weather.gov/sgx/",
    phone: null,
  },
];

const HOUR_MS = 60 * 60 * 1000;

/** Says what we know about the wall without letting anyone rely on it. */
export const wallSentence = ({ seawall }: Facts) =>
  seawall.heightFt === null
    ? "The seawall height near you is unknown, so don't count on it to keep water out."
    : `The seawall near you is about ${formatFt(seawall.heightFt)}, but that height is approximate, so don't count on it.`;

/** A given hour on the evening before a tide. */
const eveningBefore = (peak: Peak, hour: number) =>
  Date.parse(`${peak.t.slice(0, 10)}T00:00:00-08:00`) - (24 - hour) * HOUR_MS;

/** The next tide that could reach the street and still leaves an evening to prepare. */
function nextThreat({ elevation, tides, risk }: Facts, now: Date): Peak | undefined {
  const reaches = tides.peaks.filter(
    (peak) =>
      (risk.level === "high" ? peak.expectedFt : peak.worstCaseFt) >= elevation.streetFt,
  );
  const threats = reaches.length > 0 ? reaches : [risk.peak];
  return threats.find((peak) => eveningBefore(peak, 17) > now.getTime());
}

/**
 * A given hour on the evening before water could next reach the street, or null
 * when that can't be prepared for or isn't expected.
 */
export function prepareBy(facts: Facts, now: Date, hour: number): string | null {
  if (facts.risk.level === "low") return null;
  const threat = nextThreat(facts, now);
  return threat ? toPacificIso(eveningBefore(threat, hour)) : null;
}

function summarize(facts: Facts): string {
  const { elevation, risk } = facts;
  const { peak, level } = risk;
  const opening =
    `The highest water is expected ${formatDay(peak.t)} at ${formatClock(peak.t)}, at about ${formatFt(peak.expectedFt)}. ` +
    `That is ${againstStreet(peak.expectedFt, elevation.streetFt)}, which sits near ${formatFt(elevation.streetFt)}.`;

  if (level === "low") {
    return `${opening} Tidal flooding is not expected at your street, but lower areas nearby could flood.`;
  }
  if (level === "high") return `${opening} ${wallSentence(facts)}`;

  const worstCase = formatFt(peak.worstCaseFt);
  const outlook =
    peak.worstCaseFt >= elevation.streetFt
      ? `In the city's worst-case scenario, about ${worstCase}, water could reach your street.`
      : `The city's worst-case scenario is about ${worstCase}, so stay ready for conditions to change.`;
  return `${opening} ${outlook} ${wallSentence(facts)}`;
}

/** Template actions. Ids double as topics, so the writer can top up without repeats. */
export function fallbackActions(facts: Facts, now: Date): Action[] {
  const alerts: Action = {
    id: "alerts",
    title: "Sign up for city emergency alerts",
    detail: "Register for Newport Notified at NBPD.org to hear about flooding and closures.",
    deadline: null,
    sources: [KING_TIDE_NOTICE],
  };

  if (facts.risk.level === "low") {
    return [
      {
        id: "travel",
        title: "Plan around flooded streets",
        detail:
          "Low streets near the harbor could flood around the morning high tides. Don't walk or drive through water, and follow posted closures.",
        deadline: null,
        sources: [FLOOD_STEPS],
      },
      alerts,
      {
        id: "beach",
        title: "Stay off the sand berms",
        detail: "Climbing on them weakens the protection for nearby homes. Respect beach and pier closures.",
        deadline: null,
        sources: [BERM_NOTICE],
      },
    ];
  }

  const by = (hour: number) => prepareBy(facts, now, hour);
  return [
    {
      id: "sandbags",
      title: "Pick up free sandbags",
      detail:
        "Prefilled bags are at the Corporation Yard, 592 Superior Ave, while supplies last. Call 949-644-3055 to check before you go.",
      deadline: by(17),
      sources: [EL_NINO_PAGE],
    },
    {
      id: "seawall",
      title: "Check your seawall and drains",
      detail:
        "Look for low sections, cracks and openings. Check private drains and tide valves for water backing up.",
      deadline: by(17),
      sources: [KING_TIDE_NOTICE],
    },
    {
      id: "vehicles",
      title: "Move your car off low streets",
      detail: "Park away from flood-prone streets and parking areas before the morning high tide.",
      deadline: by(21),
      sources: [FLOOD_STEPS],
    },
    alerts,
  ];
}

/** Template briefing for when Claude is unavailable. Must never fail. */
export function fallbackBrief(facts: Facts, now: Date = new Date()): Brief {
  return {
    summary: summarize(facts),
    actions: fallbackActions(facts, now),
    resources: ESSENTIAL_RESOURCES,
  };
}
