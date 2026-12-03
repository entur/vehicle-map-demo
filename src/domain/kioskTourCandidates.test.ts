import { describe, expect, it } from "vitest";
import { makeSituation } from "../__fixtures__/makeSituation.ts";
import { NationalSituation } from "../types.ts";
import {
  EMPTY_TOUR_MEMORY,
  TourCandidate,
  pickNext,
  tourCandidates,
} from "./kioskTourCandidates.ts";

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

  it("takes its headline from the summary, else the description, else drops it", () => {
    const text = [{ value: "Only this", language: null }];
    const [fromDescription] = tourCandidates(
      [makeSituation({ summary: [], description: text })],
      null,
      NOW,
    );
    expect(fromDescription.headline).toBe("Only this");
    expect(numbers({ summary: [], description: [] })).toBe(0);
  });
});

describe("pickNext", () => {
  const c = (
    situationNumber: string,
    codespaceId: string | null,
    headline: string,
    createdAt: number | null = 0,
  ): TourCandidate => ({ situationNumber, codespaceId, headline, createdAt });

  /** Situation numbers of `count` picks in a row. */
  function tour(candidates: TourCandidate[], count: number) {
    let memory = EMPTY_TOUR_MEMORY;
    return Array.from({ length: count }, (_, i) => {
      const pick = pickNext(candidates, memory, i, 0)!;
      memory = pick.memory;
      return pick.situationNumber;
    });
  }

  it("is null with nothing to show", () => {
    expect(pickNext([], EMPTY_TOUR_MEMORY, NOW, 0)).toBeNull();
  });

  it("takes turns between codespaces, then finishes the larger one", () => {
    expect(
      tour(
        [
          c("a1", "AAA", "x", 3),
          c("a2", "AAA", "y", 2),
          c("a3", "AAA", "z", 1),
          c("b1", "BBB", "x"),
        ],
        4,
      ),
    ).toEqual(["a1", "b1", "a2", "a3"]);
  });

  it("starts at a random codespace, then goes on in order", () => {
    const three = [
      c("a1", "AAA", "x"),
      c("b1", "BBB", "x"),
      c("c1", "CCC", "x"),
    ];
    const startAt = (random: number) =>
      pickNext(three, EMPTY_TOUR_MEMORY, 0, random)!;
    expect(startAt(0).situationNumber).toBe("a1");
    expect(startAt(0.5).situationNumber).toBe("b1");
    expect(startAt(0.999).situationNumber).toBe("c1");
    // Only the start is random.
    const second = pickNext(three, startAt(0.5).memory, 1, 0)!;
    expect(second.situationNumber).toBe("c1");
    const third = pickNext(three, second.memory, 2, 0.5)!;
    expect(third.situationNumber).toBe("a1");
  });

  it("shows a repeated message once a round, at a new place each round", () => {
    const same = [c("a1", "AAA", "x", 2), c("a2", "AAA", "x", 1)];
    expect(tour([...same, c("a3", "AAA", "y", 0)], 4)).toEqual([
      "a1",
      "a3",
      "a2",
      "a3",
    ]);
  });

  it("puts a missing creation time last and breaks ties on the number", () => {
    expect(
      tour(
        [
          c("a3", "AAA", "x", null),
          c("a2", "AAA", "y", 5),
          c("a1", "AAA", "z", 5),
        ],
        3,
      ),
    ).toEqual(["a1", "a2", "a3"]);
  });

  it("shows a new arrival at its codespace's next turn, in the same round", () => {
    const old = [c("a1", "AAA", "x", 2), c("a2", "AAA", "y", 1)];
    const first = pickNext(old, EMPTY_TOUR_MEMORY, 0, 0)!;
    const second = pickNext(
      [...old, c("a9", "AAA", "z", 9)],
      first.memory,
      1,
      0,
    )!;
    expect(second).toMatchObject({
      situationNumber: "a9",
      position: 2,
      total: 3,
    });
  });

  it("starts a new round at position 1 and forgets what is gone", () => {
    const first = pickNext([c("a1", "AAA", "x")], EMPTY_TOUR_MEMORY, 0, 0)!;
    const next = pickNext([c("b1", "BBB", "y")], first.memory, 1, 0)!;
    expect(next).toMatchObject({ position: 1, total: 1 });
    expect(Object.keys(next.memory.lastShownAt)).toEqual(["b1"]);
  });

  it("treats no codespace as one codespace", () => {
    expect(
      tour(
        [c("n1", null, "x", 2), c("n2", null, "y", 1), c("a1", "AAA", "x")],
        3,
      ),
    ).toEqual(["n1", "a1", "n2"]);
  });
});
