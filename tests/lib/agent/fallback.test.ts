import { describe, expect, test } from "vitest";
import { fallbackBrief, formatFt } from "@/lib/agent/fallback";
import { Brief } from "@/lib/types";
import { factsFor, islandFacts, NOW } from "./facts";

const deadlines = (brief: Brief) => brief.actions.map((action) => action.deadline);

test("formatFt rounds halves up, matching the risk reasons", () => {
  expect(formatFt(1.15)).toBe("1.2 ft");
  expect(formatFt(8.139)).toBe("8.1 ft");
});

describe("fallbackBrief", () => {
  test.each([
    ["high", islandFacts()],
    ["watch", factsFor(8.5, "watch")],
    ["low", factsFor(67.56, "low")],
  ] as const)("gives a valid brief with sourced actions at %s risk", (_level, facts) => {
    const brief = fallbackBrief(facts, NOW);

    expect(Brief.parse(brief)).toEqual(brief);
    expect(brief.actions.length).toBeGreaterThanOrEqual(3);
    expect(brief.actions.every((action) => action.sources.length > 0)).toBe(true);
    expect(brief.resources.length).toBeGreaterThan(0);
    expect(new Set(brief.actions.map((action) => action.id)).size).toBe(brief.actions.length);
  });

  test("high risk says when and how far above the street", () => {
    const { summary } = fallbackBrief(islandFacts(), NOW);
    expect(summary).toContain("Thursday, Dec 24 at 8:26 AM");
    expect(summary).toContain("8.1 ft");
    expect(summary).toContain("1.5 ft above your street");
  });

  test("a margin that rounds to zero is described as street level", () => {
    const { summary } = fallbackBrief(factsFor(8.13, "high"), NOW);
    expect(summary).toContain("about level with your street");
    expect(summary).not.toContain("0.0 ft");
  });

  test("watch risk says the worst case could reach the street", () => {
    const { summary } = fallbackBrief(factsFor(8.5, "watch"), NOW);
    expect(summary).toContain("0.4 ft below your street");
    expect(summary).toContain("8.8 ft");
    expect(summary).toContain("could reach your street");
  });

  test("watch risk does not claim the worst case reaches a street above it", () => {
    const { summary } = fallbackBrief(factsFor(9, "watch"), NOW);
    expect(summary).not.toContain("could reach your street");
  });

  test("low risk does not tell residents to collect sandbags", () => {
    const brief = fallbackBrief(factsFor(67.56, "low"), NOW);
    expect(brief.summary).toContain("59.4 ft below your street");
    expect(brief.actions.map((action) => action.id)).not.toContain("sandbags");
  });

  test("says the wall height is approximate when there is one and unknown when there is not", () => {
    expect(fallbackBrief(islandFacts(), NOW).summary).toMatch(/seawall.*approximate/);
    expect(fallbackBrief(factsFor(8.5, "watch"), NOW).summary).toMatch(/seawall.*unknown/);
  });

  test("sets preparation deadlines the day before the first tide that reaches the street", () => {
    expect(deadlines(fallbackBrief(islandFacts(), NOW))[0]).toBe("2026-12-21T17:00:00-08:00");
    // At 8.1 ft only the Dec 24 peak (8.14 ft) reaches the street.
    expect(deadlines(fallbackBrief(factsFor(8.1, "high"), NOW))[0]).toBe(
      "2026-12-23T17:00:00-08:00",
    );
  });

  test("lists actions in deadline order with open-ended ones last", () => {
    const list = deadlines(fallbackBrief(islandFacts(), NOW));
    const dated = list.filter((deadline) => deadline !== null);
    expect(list).toEqual([...[...dated].sort(), ...list.slice(dated.length).map(() => null)]);
    expect(dated.length).toBeGreaterThan(1);
  });

  test("moves deadlines to the next high tide once the first has passed", () => {
    const now = new Date("2026-12-23T12:00:00-08:00");
    const list = deadlines(fallbackBrief(islandFacts(), now));
    expect(list[0]).toBe("2026-12-23T17:00:00-08:00");
  });

  test("gives no deadlines after the last high tide", () => {
    const list = deadlines(fallbackBrief(islandFacts(), new Date("2026-12-27T09:00:00-08:00")));
    expect(list.every((deadline) => deadline === null)).toBe(true);
  });

  test("never mentions the address", () => {
    expect(JSON.stringify(fallbackBrief(islandFacts(), NOW))).not.toMatch(/marine ave|92662/i);
  });
});
