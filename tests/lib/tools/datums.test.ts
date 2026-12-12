import { beforeEach, describe, expect, test } from "vitest";
import { BriefingError } from "@/lib/errors";
import {
  addDays,
  getMllwToNavd88Ft,
  getPredictionsMllw,
  pacificDay,
  pacificLocalToIso,
  pacificMidnight,
} from "@/lib/tools/datums";
import { fixture, stubTideFetch } from "./tide-fetch";

const failure = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error("expected a failure");
    },
    (error: Error) => error,
  );

describe("getMllwToNavd88Ft", () => {
  beforeEach(() => {
    stubTideFetch();
  });

  test("is MLLW minus NAVD88 from the station datums: 3.33 - 3.51", async () => {
    expect(await getMllwToNavd88Ft()).toBeCloseTo(-0.18, 9);
  });

  test("follows the looked-up values instead of a hardcoded offset", async () => {
    const datums = JSON.parse(fixture("datums.json"));
    datums.datums.find((d: { name: string }) => d.name === "NAVD88").value = 3.61;
    stubTideFetch({ datums: JSON.stringify(datums) });
    expect(await getMllwToNavd88Ft()).toBeCloseTo(-0.28, 9);
  });

  test("fails with DATA_UNAVAILABLE when NAVD88 is missing", async () => {
    const datums = JSON.parse(fixture("datums.json"));
    datums.datums = datums.datums.filter((d: { name: string }) => d.name !== "NAVD88");
    stubTideFetch({ datums: JSON.stringify(datums) });
    const error = await failure(getMllwToNavd88Ft());
    expect(error).toBeInstanceOf(BriefingError);
    expect((error as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });

  test("fails with DATA_UNAVAILABLE when the datums are in metres", async () => {
    const datums = JSON.parse(fixture("datums.json"));
    datums.units = "meters";
    stubTideFetch({ datums: JSON.stringify(datums) });
    expect(await failure(getMllwToNavd88Ft())).toBeInstanceOf(BriefingError);
  });

  test("fails with DATA_UNAVAILABLE when NOAA cannot be reached", async () => {
    stubTideFetch({ datums: 500 });
    const error = await failure(getMllwToNavd88Ft());
    expect((error as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });
});

describe("getPredictionsMllw", () => {
  test("parses hi/lo predictions with Pacific ISO times", async () => {
    stubTideFetch();
    const highs = (await getPredictionsMllw("20261222", "20261226", "hilo")).filter(
      (p) => p.type === "H",
    );
    expect(highs).toContainEqual({
      t: "2026-12-24T08:26:00-08:00",
      day: "2026-12-24",
      mllwFt: 7.169,
      type: "H",
    });
  });

  test("asks NOAA for MLLW feet in local time", async () => {
    const calls = stubTideFetch();
    await getPredictionsMllw("20261222", "20261226", "6");
    const params = calls.kingTide6min[0].searchParams;
    expect(params.get("station")).toBe("9410580");
    expect(params.get("datum")).toBe("MLLW");
    expect(params.get("units")).toBe("english");
    expect(params.get("time_zone")).toBe("lst_ldt");
  });

  test("treats NOAA's error-in-a-200 as DATA_UNAVAILABLE", async () => {
    stubTideFetch({ kingTideHilo: fixture("noaa-error.json") });
    const error = await failure(getPredictionsMllw("20261222", "20261226", "hilo"));
    expect((error as BriefingError).code).toBe("DATA_UNAVAILABLE");
  });

  test("treats an empty prediction list as DATA_UNAVAILABLE", async () => {
    stubTideFetch({ kingTideHilo: '{ "predictions": [] }' });
    expect(await failure(getPredictionsMllw("20261222", "20261226", "hilo"))).toBeInstanceOf(
      BriefingError,
    );
  });
});

describe("Pacific time helpers", () => {
  test("NOAA local times get the standard offset in December", () => {
    expect(pacificLocalToIso("2026-12-24 08:26")).toBe("2026-12-24T08:26:00-08:00");
  });

  test("and the daylight offset in summer", () => {
    expect(pacificLocalToIso("2026-07-04 12:00")).toBe("2026-07-04T12:00:00-07:00");
  });

  test("pacificDay puts a UTC instant on its Pacific calendar day", () => {
    expect(pacificDay(new Date("2026-12-05T07:54:00Z"))).toBe("2026-12-04");
    expect(pacificDay(new Date("2026-12-05T08:00:00Z"))).toBe("2026-12-05");
  });

  test("pacificMidnight is 08:00 UTC in December", () => {
    expect(pacificMidnight("2026-12-05").toISOString()).toBe("2026-12-05T08:00:00.000Z");
  });

  test("addDays crosses month ends", () => {
    expect(addDays("2026-12-01", -7)).toBe("2026-11-24");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
