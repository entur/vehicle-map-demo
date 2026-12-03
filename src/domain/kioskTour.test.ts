import { describe, expect, it } from "vitest";
import {
  INITIAL_TOUR_STATE,
  TourEvent,
  TourPhase,
  isFeedSettled,
  tourEffectsOf,
  tourStep,
} from "./kioskTour.ts";

const CONFIG = { dwellMs: 30_000, idleMs: 120_000 };
const A = {
  situationNumber: "a1",
  codespaceId: "AAA",
  headline: "x",
  createdAt: 2,
};
const B = {
  situationNumber: "b1",
  codespaceId: "BBB",
  headline: "y",
  createdAt: 1,
};
const tick = (now: number, candidates = [A, B], settled = true): TourEvent => ({
  type: "tick",
  now,
  settled,
  candidates,
  random: 0,
});
const run = (events: TourEvent[], from = INITIAL_TOUR_STATE) =>
  events.reduce((state, event) => tourStep(state, event, CONFIG), from);

it("settles 2 s after the first frame", () => {
  expect(isFeedSettled(null, 5_000)).toBe(false);
  expect(isFeedSettled(1_000, 2_999)).toBe(false);
  expect(isFeedSettled(1_000, 3_000)).toBe(true);
});

it("waits for a settled feed, then picks", () => {
  expect(run([tick(0, [A], false)])).toBe(INITIAL_TOUR_STATE);
  expect(run([tick(0)]).phase).toEqual({
    kind: "touring",
    situationNumber: "a1",
    since: 0,
    position: 1,
    total: 2,
  });
  expect(run([tick(0, [])]).phase).toEqual({
    kind: "waiting",
    reason: "noMatch",
  });
});

it("starts where the tick's random number points", () => {
  const event = { ...tick(0), random: 0.9 } as TourEvent;
  expect(run([event]).phase).toMatchObject({ situationNumber: "b1" });
});

it("moves on after the dwell", () => {
  const first = run([tick(0)]);
  expect(run([tick(29_999)], first)).toBe(first);
  expect(run([tick(30_000)], first).phase).toMatchObject({
    situationNumber: "b1",
    since: 30_000,
  });
});

it("moves on when its target is gone", () => {
  expect(run([tick(0), tick(1_000, [B])]).phase).toMatchObject({
    situationNumber: "b1",
  });
  expect(run([tick(0), tick(1_000, [])]).phase).toEqual({
    kind: "waiting",
    reason: "noMatch",
  });
});

it("restarts the dwell of a single candidate", () => {
  expect(run([tick(0, [A]), tick(30_000, [A])]).phase).toMatchObject({
    situationNumber: "a1",
    since: 30_000,
  });
});

it("pauses on input, coalescing less than a second apart", () => {
  const paused = run([tick(0), { type: "input", now: 5_000 }]);
  expect(paused.phase).toEqual({ kind: "paused", lastInputAt: 5_000 });
  expect(run([{ type: "input", now: 5_999 }], paused)).toBe(paused);
  expect(run([tick(124_999)], paused)).toBe(paused);
});

it("resumes through waiting, after the idle time or at once", () => {
  const paused = run([tick(0, [A]), { type: "input", now: 5_000 }]);
  const starting = { kind: "waiting", reason: "starting" };
  expect(run([tick(125_000, [A])], paused).phase).toEqual(starting);
  const resumed = run([{ type: "resume", now: 6_000 }], paused);
  expect(resumed.phase).toEqual(starting);
  expect(run([tick(7_000, [A])], resumed).phase).toMatchObject({
    situationNumber: "a1",
  });
});

it("ignores resume when not paused", () => {
  const first = run([tick(0)]);
  expect(run([{ type: "resume", now: 1 }], first)).toBe(first);
});

it("keeps its memory while the feed refills", () => {
  const resumed = run([
    tick(0),
    { type: "input", now: 1_000 },
    { type: "resume", now: 2_000 },
    tick(3_000, [], false),
    tick(4_000, [A], false),
    tick(5_000),
  ]);
  expect(resumed.phase).toMatchObject({ situationNumber: "b1", position: 2 });
});

describe("tourEffectsOf", () => {
  const touring = (situationNumber: string, since = 0): TourPhase => ({
    kind: "touring",
    situationNumber,
    since,
    position: 1,
    total: 2,
  });
  const waiting: TourPhase = { kind: "waiting", reason: "starting" };
  const pausedAt = (lastInputAt: number): TourPhase => ({
    kind: "paused",
    lastInputAt,
  });

  it("selects each new situation", () => {
    expect(tourEffectsOf(waiting, touring("a1"))).toEqual(["select"]);
    expect(tourEffectsOf(touring("a1"), touring("b1"))).toEqual(["select"]);
    expect(tourEffectsOf(touring("a1"), touring("a1", 30_000))).toEqual([]);
  });
  it("clears the selection when nothing is left", () => {
    expect(tourEffectsOf(touring("a1"), waiting)).toEqual(["clearSelection"]);
  });
  it("holds the camera only when paused in flight", () => {
    expect(tourEffectsOf(touring("a1"), pausedAt(2_999))).toEqual([
      "holdCamera",
    ]);
    expect(tourEffectsOf(touring("a1"), pausedAt(3_000))).toEqual([]);
  });
  it("clears the visitor's selection, then restores, on resume", () => {
    expect(tourEffectsOf(pausedAt(0), waiting)).toEqual([
      "clearSelection",
      "restoreSetup",
    ]);
  });
});
