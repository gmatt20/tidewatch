/**
 * MOCK Balboa Island briefing for UI work. Never serve this from the API.
 *
 * The tide, offset and street numbers were measured on 2026-12-12. The seawall
 * height is a placeholder. In real briefings it is often null.
 */
import type { Briefing, Peak } from "./types";

const STREET_FT = 6.624;
const EXPECTED_OFFSET_FT = 1.15;
const WORST_CASE_OFFSET_FT = 22 / 12;

/** NOAA predictions for station 9410580, feet NAVD88, every 30 minutes. */
// prettier-ignore
const PREDICTED_FT = [
  // Dec 22
  2.001, 1.982, 2.065, 2.257, 2.557, 2.954, 3.433, 3.969, 4.533, 5.092, 5.609, 6.05,
  6.382, 6.576, 6.612, 6.478, 6.171, 5.7, 5.082, 4.343, 3.519, 2.646, 1.768, 0.923,
  0.153, -0.51, -1.037, -1.407, -1.608, -1.637, -1.5, -1.211, -0.794, -0.276, 0.309, 0.923,
  1.531, 2.097, 2.59, 2.986, 3.266, 3.425, 3.463, 3.391, 3.229, 3.001, 2.739, 2.475,
  // Dec 23
  2.24, 2.065, 1.975, 1.989, 2.119, 2.369, 2.732, 3.196, 3.738, 4.33, 4.937, 5.521,
  6.045, 6.47, 6.763, 6.897, 6.854, 6.625, 6.213, 5.631, 4.904, 4.063, 3.148, 2.202,
  1.27, 0.396, -0.381, -1.026, -1.512, -1.822, -1.947, -1.889, -1.659, -1.276, -0.768, -0.169,
  0.483, 1.148, 1.788, 2.366, 2.852, 3.224, 3.467, 3.577, 3.562, 3.437, 3.225, 2.957,
  // Dec 24
  2.664, 2.383, 2.147, 1.985, 1.921, 1.974, 2.152, 2.453, 2.87, 3.383, 3.967, 4.589,
  5.211, 5.793, 6.297, 6.683, 6.921, 6.987, 6.865, 6.552, 6.055, 5.393, 4.596, 3.698,
  2.744, 1.779, 0.849, -0.004, -0.739, -1.325, -1.739, -1.967, -2.004, -1.859, -1.545, -1.087,
  -0.517, 0.128, 0.809, 1.485, 2.116, 2.67, 3.118, 3.44, 3.627, 3.68, 3.609, 3.434,
  // Dec 25
  3.181, 2.883, 2.575, 2.29, 2.063, 1.921, 1.887, 1.973, 2.185, 2.519, 2.963, 3.495,
  4.085, 4.701, 5.302, 5.85, 6.306, 6.635, 6.808, 6.805, 6.616, 6.241, 5.694, 4.995,
  4.178, 3.28, 2.346, 1.419, 0.546, -0.234, -0.886, -1.381, -1.701, -1.837, -1.789, -1.567,
  -1.191, -0.688, -0.09, 0.565, 1.237, 1.887, 2.48, 2.983, 3.373, 3.634, 3.762, 3.76,
  // Dec 26
  3.642, 3.43, 3.152, 2.841, 2.53, 2.252, 2.039, 1.914, 1.897, 1.998, 2.218, 2.553,
  2.986, 3.494, 4.05, 4.619, 5.163, 5.647, 6.035, 6.295, 6.404, 6.345, 6.114, 5.713,
  5.159, 4.475, 3.695, 2.855, 1.997, 1.163, 0.394, -0.275, -0.813, -1.199, -1.417, -1.463,
  -1.342, -1.065, -0.654, -0.136, 0.457, 1.089, 1.722, 2.322, 2.856, 3.296, 3.623, 3.825,
];

const SERIES_START = Date.parse("2026-12-22T00:00:00-08:00");
const HALF_HOUR_MS = 30 * 60 * 1000;
const PACIFIC_OFFSET_MS = 8 * 60 * 60 * 1000;

const toPacificIso = (ms: number) =>
  new Date(ms - PACIFIC_OFFSET_MS).toISOString().replace(".000Z", "-08:00");

const peak = (t: string, predictedFt: number): Peak => ({
  t,
  predictedFt,
  expectedFt: predictedFt + EXPECTED_OFFSET_FT,
  worstCaseFt: predictedFt + WORST_CASE_OFFSET_FT,
});

const highestPeak = peak("2026-12-24T08:26:00-08:00", 6.989);

const EL_NINO_PAGE = {
  title: "El Niño and Coastal Flood Preparedness",
  url: "https://www.newportbeachca.gov/trending/community-issues/el-ni-o",
};
const KING_TIDE_NOTICE = {
  title: "City asks residents to prepare for higher king tides",
  url: "https://www.newportbeachca.gov/Home/Components/News/News/44996/2720",
};

export const mockBriefing: Briefing = {
  location: {
    input: "123 Marine Ave, Newport Beach, CA",
    matchedAddress: "123 MARINE AVE, NEWPORT BEACH, CA, 92662",
    lat: 33.604785,
    lon: -117.889857,
    zip: "92662",
    neighborhood: "Balboa Island",
    source: "census",
  },
  elevation: { streetFt: STREET_FT, datum: "NAVD88", source: "epqs" },
  seawall: {
    heightFt: 9,
    approximate: true,
    note: "Placeholder for UI work, not a confirmed height.",
    sourceUrl: null,
  },
  tides: {
    stationId: "9410580",
    datum: "NAVD88",
    mllwToNavd88Ft: -0.18,
    offset: {
      expectedFt: EXPECTED_OFFSET_FT,
      worstCaseFt: WORST_CASE_OFFSET_FT,
      basis: "harbor-gauge",
      daysUsed: 7,
      note: "High tides in Newport Harbor averaged 1.15 ft above predictions from Dec 5 to 11.",
      sourceUrl: "https://mesonet.agron.iastate.edu/sites/site.php?station=BYBC1&network=CA_DCP",
    },
    series: PREDICTED_FT.map((predictedFt, i) => ({
      t: toPacificIso(SERIES_START + i * HALF_HOUR_MS),
      predictedFt,
    })),
    peaks: [
      peak("2026-12-22T06:52:00-08:00", 6.619),
      peak("2026-12-23T07:38:00-08:00", 6.903),
      highestPeak,
      peak("2026-12-25T09:15:00-08:00", 6.83),
      peak("2026-12-26T10:05:00-08:00", 6.406),
    ],
  },
  risk: {
    level: "high",
    peak: highestPeak,
    marginFt: highestPeak.expectedFt - STREET_FT,
    wallOvertopped: false,
    reasons: [
      "The expected peak is about 1.5 ft above your street.",
      "Recent high tides have run about 1.2 ft above predictions.",
    ],
  },
  alerts: [],
  summary:
    "The highest tide is expected Thursday, Dec 24 around 8:26 AM, at about 8.1 ft. " +
    "Your street sits near 6.6 ft, so water could reach it if it gets past the seawall or comes up through drains. " +
    "Seawall heights are approximate, so prepare as if the street could flood.",
  actions: [
    {
      id: "sandbags",
      title: "Pick up free sandbags",
      detail:
        "Prefilled bags are at the Corporation Yard, 592 Superior Ave, while supplies last. Call 949-644-3055 to check.",
      deadline: "2026-12-21T17:00:00-08:00",
      sources: [EL_NINO_PAGE],
    },
    {
      id: "seawall",
      title: "Check your seawall and drains",
      detail: "Look for low sections, cracks and drains that could let water back up.",
      deadline: "2026-12-21T17:00:00-08:00",
      sources: [KING_TIDE_NOTICE],
    },
    {
      id: "car",
      title: "Move your car to higher ground",
      detail: "Park away from low streets before the morning high tides.",
      deadline: "2026-12-22T04:30:00-08:00",
      sources: [],
    },
    {
      id: "alerts",
      title: "Sign up for city emergency alerts",
      detail: "Register with Newport Notified to hear about closures and warnings.",
      deadline: null,
      sources: [KING_TIDE_NOTICE],
    },
  ],
  resources: [
    {
      name: "Municipal Operations",
      detail: "Sandbag availability",
      url: EL_NINO_PAGE.url,
      phone: "949-644-3055",
    },
    {
      name: "Community Development",
      detail: "Seawall permits and flood recovery",
      url: KING_TIDE_NOTICE.url,
      phone: "949-644-3200",
    },
  ],
  generatedAt: "2026-12-12T12:00:00-08:00",
  cached: false,
  degraded: [],
};
