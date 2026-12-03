import { describe, expect, it } from "vitest";
import { makeSituation } from "../__fixtures__/makeSituation.ts";
import { Affects, SeverityEnumeration } from "../types.ts";
import { appliesTo, tourText, tourWaitingText } from "./kioskTourText.ts";

const NOW = Date.parse("2026-08-15T12:00:00Z"); // inside makeSituation's period

function affects(lines: (string | null)[], stops: (string | null)[]): Affects {
  return {
    vehicleModes: null,
    stopPoints: stops.map((name, i) => ({ id: `s${i}`, name, location: null })),
    stopPlaces: null,
    operators: null,
    vehicleJourneys: null,
    affectedLines: lines.map((publicCode, i) => ({
      // The feed sends null where the type says string.
      line: {
        lineRef: `AAA:Line:${i}`,
        lineName: "",
        publicCode: publicCode as string,
      },
      stops: null,
      affectedPointsOnLink: null,
    })),
  };
}

describe("appliesTo", () => {
  it("names lines, then stops", () => {
    expect(appliesTo(affects(["81"], ["Bjørvika"]))).toBe("Line 81 · Bjørvika");
    expect(appliesTo(affects(["1", "2"], []))).toBe("Lines 1, 2");
  });
  it("caps at three lines and two stops, counting the rest", () => {
    expect(appliesTo(affects(["1", "2", "3", "4", "5"], ["A", "B", "C"]))).toBe(
      "Lines 1, 2, 3 +2 · A, B +1",
    );
  });
  it("names each once, whichever source it came from", () => {
    const both = affects(["1", "1"], ["A", "A"]);
    both.vehicleJourneys = [
      {
        serviceJourney: null,
        datedServiceJourney: null,
        line: { lineRef: "AAA:Line:1", lineName: "", publicCode: "1" },
        operator: null,
        stops: [
          { stop: { id: "q", name: "A", location: null }, stopConditions: [] },
        ],
        affectedPointsOnLink: null,
      },
    ];
    expect(appliesTo(both)).toBe("Line 1 · A");
  });
  it("leaves out what has no name", () => {
    expect(appliesTo(affects([null], [null]))).toBeNull();
    expect(appliesTo(null)).toBeNull();
  });
});

describe("tourText", () => {
  const t = (value: string) => [{ value, language: "NO" }];
  it("adds the description, else the advice, when it says something new", () => {
    const body = (description: string, advice: string) =>
      tourText(
        makeSituation({
          summary: t("Head"),
          description: t(description),
          advice: t(advice),
        }),
        NOW,
      ).body;
    expect(body("More", "Advice")).toBe("More");
    expect(body("Head", "Advice")).toBe("Advice");
    expect(body("Head", "Head")).toBeNull();
  });
  it("dates it from the active period", () => {
    expect(tourText(makeSituation(), NOW).sinceMs).toBe(
      Date.parse("2026-08-01T00:00:00Z"),
    );
    expect(
      tourText(makeSituation({ validityPeriods: [] }), NOW).sinceMs,
    ).toBeNull();
  });
  it("names only the severities above normal", () => {
    const severity = (value: SeverityEnumeration | null) =>
      tourText(makeSituation({ severity: value }), NOW).severity;
    expect(severity("verySevere")).toBe("Very severe");
    expect(severity("severe")).toBe("Severe");
    for (const value of ["normal", "undefined", "noImpact", null] as const) {
      expect(severity(value)).toBeNull();
    }
  });
});

it("says why it waits", () => {
  expect(tourWaitingText("starting", "connecting", 0)).toBe("Connecting…");
  expect(tourWaitingText("starting", "empty", 0)).toBe(
    "No situations published in this environment",
  );
  expect(tourWaitingText("starting", "error", 0)).toBe(
    "Situations unavailable, retrying…",
  );
  expect(tourWaitingText("starting", "live", 20)).toBe("Finding a situation…");
  expect(tourWaitingText("noMatch", "live", 20)).toBe(
    "No current situations to show",
  );
  expect(tourWaitingText("noMatch", "error", 20)).toBe(
    "No current situations to show",
  );
});
