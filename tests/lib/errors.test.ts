import { describe, expect, test } from "vitest";
import { BriefingError } from "@/lib/errors";

describe("BriefingError", () => {
  test.each([
    ["BAD_REQUEST", 400],
    ["ADDRESS_NOT_FOUND", 422],
    ["OUT_OF_AREA", 422],
    ["DATA_UNAVAILABLE", 503],
  ] as const)("%s maps to HTTP %i", (code, status) => {
    const error = new BriefingError(code, "Something a resident can read.");

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.status).toBe(status);
    expect(error.message).toBe("Something a resident can read.");
  });
});
