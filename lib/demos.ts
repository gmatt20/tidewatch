/**
 * The demo addresses: the Hero's chips send them, and `npm run cache:demos`
 * pre-builds a briefing for each. Keep both reading this one list, or the
 * cache is never used.
 */
export const DEMO_ADDRESSES = [
  {
    id: "balboa-island",
    label: "Balboa Island",
    address: "123 Marine Ave, Newport Beach, CA 92662",
    lat: 33.604785,
    lon: -117.889857,
  },
  {
    id: "balboa-peninsula",
    label: "Balboa Peninsula",
    address: "600 E Balboa Blvd, Newport Beach, CA 92661",
    lat: 33.602573,
    lon: -117.900896,
  },
  {
    id: "corona-del-mar",
    label: "Corona del Mar bluffs",
    address: "2900 Ocean Blvd, Corona del Mar, CA 92625",
    lat: 33.595296,
    lon: -117.87695,
  },
] as const;

export type Demo = (typeof DEMO_ADDRESSES)[number];
