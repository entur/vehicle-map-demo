import { describe, expect, it } from "vitest";
import {
  clockFromFrame,
  feedTimeAt,
  LIVE_CLOCK,
  localDateOf,
  localTimeOn,
  minutesIntoLocalDay,
  replayFromQueryParams,
  vehicleTtlMs,
  withReplayQueryParams,
} from "./replay.ts";

const FROM = Date.parse("2026-12-10T07:30:00Z");

describe("replayFromQueryParams", () => {
  it("reads the start and speed of a replay link", () => {
    expect(
      replayFromQueryParams(
        new URLSearchParams("replay=2026-12-10T07:30:00Z&speed=5"),
      ),
    ).toEqual({ fromMs: FROM, speed: 5 });
  });

  it("reads an offset typed into the link unescaped", () => {
    expect(
      replayFromQueryParams(
        new URLSearchParams("replay=2026-12-10T08:30+01:00"),
      )?.fromMs,
    ).toBe(FROM);
  });

  it("is the live feed without a replay time, or with one it cannot read", () => {
    expect(replayFromQueryParams(new URLSearchParams("speed=5"))).toBeNull();
    expect(
      replayFromQueryParams(new URLSearchParams("replay=yesterday")),
    ).toBeNull();
  });

  it("plays at speed 1 when the speed is missing or out of range", () => {
    for (const speed of [
      "",
      "&speed=0",
      "&speed=-2",
      "&speed=5000",
      "&speed=x",
    ])
      expect(
        replayFromQueryParams(
          new URLSearchParams(`replay=2026-12-10T07:30:00Z${speed}`),
        )?.speed,
      ).toBe(1);
  });
});

describe("the feed clock", () => {
  it("is the wall clock in the live feed", () => {
    expect(feedTimeAt(LIVE_CLOCK, 1234)).toBe(1234);
  });

  it("runs on from a frame's replay time at the replay's speed", () => {
    const clock = clockFromFrame(
      { replayTime: "2026-12-10T07:30:00.000Z" },
      5,
      10_000,
    )!;
    expect(feedTimeAt(clock, 10_000)).toBe(FROM);
    expect(feedTimeAt(clock, 12_000)).toBe(FROM + 10_000);
  });

  it("is not set by a frame without a replay time", () => {
    expect(clockFromFrame(undefined, 1, 0)).toBeNull();
    expect(clockFromFrame({ replayTime: "soon" }, 1, 0)).toBeNull();
  });
});

describe("vehicleTtlMs", () => {
  it("keeps a live vehicle until it is maxDataAge old", () => {
    expect(vehicleTtlMs(100_000, 30, LIVE_CLOCK, 110_000)).toBe(20_000);
    expect(vehicleTtlMs(100_000, 30, LIVE_CLOCK, 200_000)).toBe(0);
  });

  it("keeps a replayed vehicle by the replay time, not the wall clock", () => {
    const clock = { feedMs: FROM, wallMs: Date.now(), speed: 1 };
    expect(vehicleTtlMs(FROM - 10_000, 30, clock, clock.wallMs)).toBe(20_000);
  });

  it("lets a vehicle go as many times as fast as the replay plays", () => {
    const clock = { feedMs: FROM, wallMs: 0, speed: 5 };
    expect(vehicleTtlMs(FROM, 30, clock, 0)).toBe(6_000);
  });
});

describe("withReplayQueryParams", () => {
  const page = new URL("http://localhost:5173/?mode=vehicles&codespaceId=ATB");

  it("writes a replay as a link reads it back, keeping the other params", () => {
    const url = withReplayQueryParams(page, { fromMs: FROM + 1234, speed: 5 });
    expect(url.searchParams.get("replay")).toBe("2026-12-10T07:30:01Z");
    expect(url.searchParams.get("codespaceId")).toBe("ATB");
    expect(replayFromQueryParams(url.searchParams)).toEqual({
      fromMs: FROM + 1000,
      speed: 5,
    });
  });

  it("drops the replay for the live feed", () => {
    const replaying = withReplayQueryParams(page, { fromMs: FROM, speed: 5 });
    const live = withReplayQueryParams(replaying, null);
    expect(live.searchParams.has("replay")).toBe(false);
    expect(live.searchParams.has("speed")).toBe(false);
    expect(live.searchParams.get("mode")).toBe("vehicles");
  });
});

describe("local days and times", () => {
  it("goes from a date and minutes to a moment and back", () => {
    const ms = localTimeOn("2026-12-10", 8 * 60 + 31);
    expect(localDateOf(ms)).toBe("2026-12-10");
    expect(minutesIntoLocalDay(ms)).toBe(8 * 60 + 31);
    expect(localTimeOn("2026-12-10", 0)).toBe(new Date(2026, 11, 10).getTime());
  });
});
