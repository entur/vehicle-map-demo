import { describe, expect, it } from "vitest";
import { makeSituation } from "../__fixtures__/makeSituation.ts";
import { NationalSituation } from "../types.ts";
import { headlineOf, pickNext, tourCandidates } from "./kioskTourCandidates.ts";

const NOW = Date.parse("2026-08-15T12:00:00Z"); // inside makeSituation's period

describe("tourCandidates", () => {
  const numbers = (overrides: Partial<NationalSituation>, codespace = null) =>
    tourCandidates([makeSituation(overrides)], codespace, NOW).length;

  it("takes active situations only", () => {
    const period = (startTime: string | null, endTime: string | null) => ({
      validityPeriods: [{ startTime, endTime }],
    });
    expect(numbers({})).toBe(1);
    expect(numbers({ validityPeriods: [] })).toBe(1);
    expect(numbers(period(null, null))).toBe(1);
    expect(numbers(period("2026-08-01T00:00:00Z", null))).toBe(1);
    expect(numbers(period(null, "2026-08-15T11:59:59Z"))).toBe(0);
    expect(numbers(period("2026-08-15T12:00:01Z", null))).toBe(0);
  });

  it("keeps to the codespace", () => {
    const own = [makeSituation()]; // codespace TST
    expect(tourCandidates(own, "TST", NOW)).toHaveLength(1);
    expect(tourCandidates(own, "AAA", NOW)).toHaveLength(0);
  });

  it("drops a situation with nothing to read", () => {
    const text = [{ value: "Only this", language: null }];
    expect(numbers({ summary: [], description: text })).toBe(1);
    expect(numbers({ summary: [], description: [] })).toBe(0);
  });
});

describe("headlineOf", () => {
  it("is the summary, else the description", () => {
    const text = [{ value: "Only this", language: null }];
    expect(headlineOf(makeSituation({ description: text }))).toBe("Summary");
    expect(headlineOf(makeSituation({ summary: [], description: text }))).toBe(
      "Only this",
    );
  });
});

describe("pickNext", () => {
  const three = ["a", "b", "c"];

  it("is null with nothing to show", () => {
    expect(pickNext([], null, 0)).toBeNull();
  });

  it("picks any of them, each as likely as the others", () => {
    expect(pickNext(three, null, 0)).toBe("a");
    expect(pickNext(three, null, 0.5)).toBe("b");
    expect(pickNext(three, null, 0.999)).toBe("c");
  });

  it("never picks the one just shown while there is another", () => {
    expect(pickNext(three, "a", 0)).toBe("b");
    expect(pickNext(three, "b", 0.5)).toBe("c");
    expect(pickNext(["a"], "a", 0.5)).toBe("a");
  });

  it("is not troubled by a last one that is gone", () => {
    expect(pickNext(three, "gone", 0.999)).toBe("c");
  });
});
