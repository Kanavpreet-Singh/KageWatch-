import { describe, expect, it } from "vitest";
import { certificateWarningLevel, daysUntil } from "../src";

describe("certificate expiry", () => {
  it.each([
    [90, null],
    [15, null],
    [14, 14],
    [8, 14],
    [7, 7],
    [2, 7],
    [1, 1],
    [0, 1],
    [-3, 1],
  ])("with %i days left warns at level %s", (days, level) => {
    expect(certificateWarningLevel(days)).toBe(level);
  });

  it("counts whole days remaining", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(daysUntil(new Date("2026-01-02T23:00:00Z"), now)).toBe(1);
  });
});
