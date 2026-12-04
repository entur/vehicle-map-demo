import { describe, expect, it } from "vitest";
import { formatDelay } from "./delayThresholds.ts";

describe("formatDelay", () => {
  it.each([
    [-180, "3 min early"],
    [-60, "1 min early"],
    [-59, "On time"],
    [0, "On time"],
    [59, "On time"],
    [60, "1 min late"],
    [180, "3 min late"],
  ])("formats %i s as %s", (seconds, text) => {
    expect(formatDelay(seconds)).toBe(text);
  });
});
