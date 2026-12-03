import { describe, expect, it } from "vitest";
import type { Filter } from "../types.ts";
import {
  CandidatePool,
  KioskVehicle,
  RECENT_PICKS,
  vehicleKey,
} from "./kioskCandidates.ts";
import type { KioskWorld } from "./kioskJourney.ts";
import {
  ABSENT_GRACE_MS,
  ARRIVE_TIMEOUT_MS,
  DEFAULT_DWELL_MS,
  DEFAULT_TOUR_DWELL_MS,
  IDLE_MS,
  INITIAL_KIOSK_STATE,
  KioskConfig,
  KioskEvent,
  KioskPhase,
  KioskState,
  LEAVE_MS,
  LOCK_ON_TIMEOUT_MS,
  MAX_MISSES,
  STATIONARY_MS,
  STOP_WAIT_CAP_MS,
  effectsOf,
  formatCountdown,
  kioskView,
  parseKioskParam,
  parseKioskSettings,
  restoredFilter,
  step,
  targetOf,
  withKioskParams,
} from "./kioskSchedule.ts";

const T0 = Date.parse("2026-10-05T12:00:00Z");
const FIXED_PARAM = "59.911,10.755,17.5,55,-30";
const FIXED_CAMERA = {
  latitude: 59.911,
  longitude: 10.755,
  zoom: 17.5,
  pitch: 55,
  bearing: -30,
};
const CONFIG: KioskConfig = { dwellMs: 180_000, idleMs: 120_000 };

function vehicle(id: string): KioskVehicle {
  return {
    key: vehicleKey(id, `SJ:${id}`),
    vehicleId: id,
    serviceJourneyId: `SJ:${id}`,
    date: "2026-10-05",
    codespaceId: "ATB",
    mode: "BUS",
    lineCode: "3",
    destinationName: "Hallset",
    lon: 10.4,
    lat: 63.43,
    lastUpdated: T0 - 1_000,
    monitored: true,
  };
}

const TARGET = vehicle("a");
const NO_WORLD: KioskWorld = {
  targetInFeed: false,
  stillForMs: 0,
  absentForMs: Infinity,
  journeyEnded: false,
  lastArrivalAt: null,
};
const IN_FEED: KioskWorld = { ...NO_WORLD, targetInFeed: true, absentForMs: 0 };
/** Gone from the live data for a moment, as a slow reporter often is. */
const BRIEFLY_GONE: KioskWorld = { ...NO_WORLD, absentForMs: 1_000 };
const EMPTY_POOL: CandidatePool = {
  current: null,
  previous: null,
  maxDataAgeSeconds: 30,
};
const POOL: CandidatePool = {
  current: { fetchedAt: T0, vehicles: [TARGET] },
  previous: null,
  maxDataAgeSeconds: 30,
};
const NO_MATCH_POOL: CandidatePool = {
  current: { fetchedAt: T0, vehicles: [] },
  previous: null,
  maxDataAgeSeconds: 30,
};

function tick(
  now: number,
  world: KioskWorld = NO_WORLD,
  pool: CandidatePool = POOL,
): KioskEvent {
  return { type: "tick", now, world, pool, random: 0 };
}

function at(phase: KioskPhase, recent: string[] = []): KioskState {
  return { phase, recent };
}

const CHASING = at({ kind: "chasing", target: TARGET, since: T0 });
const WAITING_FOR_STOP = at({
  kind: "waitingForStop",
  target: TARGET,
  chaseSince: T0,
  since: T0 + CONFIG.dwellMs,
});

/** Where a switch made at `now` lands when the pool holds TARGET. */
function leavingAt(now: number, misses = 0): KioskPhase {
  return { kind: "leaving", target: TARGET, since: now, misses };
}

describe("parseKioskParam", () => {
  it("is off without the param", () => {
    expect(parseKioskParam("")).toBeNull();
    expect(parseKioskParam("?codespaceId=ATB")).toBeNull();
  });

  it("reads whole seconds as a dwell in ms", () => {
    expect(parseKioskParam("?kiosk=60")).toBe(60_000);
    expect(parseKioskParam("?codespaceId=ATB&kiosk=30")).toBe(30_000);
  });

  it("falls back to the default dwell on anything else", () => {
    for (const search of [
      "?kiosk",
      "?kiosk=",
      "?kiosk=0",
      "?kiosk=-5",
      "?kiosk=abc",
      "?kiosk=1.5",
    ]) {
      expect(parseKioskParam(search)).toBe(DEFAULT_DWELL_MS);
    }
  });
});

describe("parseKioskSettings", () => {
  it("is off without the kiosk param, whatever kioskIdle says", () => {
    expect(parseKioskSettings("")).toBeNull();
    expect(parseKioskSettings("?kioskIdle=30")).toBeNull();
  });

  it("uses the default idle time when kioskIdle is absent", () => {
    expect(parseKioskSettings("?kiosk=60")).toEqual({
      kind: "chase",
      dwellMs: 60_000,
      idleMs: IDLE_MS,
    });
  });

  it("reads kioskIdle as whole seconds", () => {
    expect(parseKioskSettings("?kiosk=60&kioskIdle=30")).toEqual({
      kind: "chase",
      dwellMs: 60_000,
      idleMs: 30_000,
    });
  });

  it("falls back to the defaults on anything else", () => {
    for (const raw of ["", "0", "-5", "abc", "1.5"]) {
      expect(parseKioskSettings(`?kiosk=x&kioskIdle=${raw}`)).toEqual({
        kind: "chase",
        dwellMs: DEFAULT_DWELL_MS,
        idleMs: IDLE_MS,
      });
    }
  });

  it("reads a fixed view with its camera, view dimension and idle time", () => {
    expect(
      parseKioskSettings(`?kioskView=${FIXED_PARAM}&view=3d&kioskIdle=30`),
    ).toEqual({
      kind: "fixed",
      camera: FIXED_CAMERA,
      dimension: "3d",
      idleMs: 30_000,
    });
    expect(parseKioskSettings(`?kioskView=${FIXED_PARAM}`)).toEqual({
      kind: "fixed",
      camera: FIXED_CAMERA,
      dimension: "2d",
      idleMs: IDLE_MS,
    });
  });

  it("prefers a fixed view to a chase when a link has both", () => {
    expect(parseKioskSettings(`?kiosk=60&kioskView=${FIXED_PARAM}`)?.kind).toBe(
      "fixed",
    );
  });

  it("ignores a malformed fixed view", () => {
    expect(parseKioskSettings("?kioskView=1,2")).toBeNull();
    expect(parseKioskSettings("?kioskView=1,2&kiosk=60")?.kind).toBe("chase");
  });

  it("is a tour in situations mode, with its own default dwell", () => {
    expect(
      parseKioskSettings("?mode=situations&kiosk=45&kioskIdle=30"),
    ).toEqual({ kind: "tour", dwellMs: 45_000, idleMs: 30_000 });
    for (const raw of ["", "0", "abc"]) {
      expect(parseKioskSettings(`?mode=situations&kiosk=${raw}`)).toEqual({
        kind: "tour",
        dwellMs: DEFAULT_TOUR_DWELL_MS,
        idleMs: IDLE_MS,
      });
    }
  });

  it("is a chase in vehicles mode and in a mode it does not know", () => {
    for (const mode of ["vehicles", "nonsense"]) {
      expect(parseKioskSettings(`?mode=${mode}&kiosk=60`)?.kind).toBe("chase");
    }
  });

  it("is a fixed view whatever the mode says", () => {
    expect(
      parseKioskSettings(`?mode=situations&kiosk=60&kioskView=${FIXED_PARAM}`)
        ?.kind,
    ).toBe("fixed");
  });
});

describe("withKioskParams", () => {
  const BASE = "https://example.test/?mode=vehicles&codespaceId=ATB";

  it("sets the dwell in seconds and omits the default idle time", () => {
    expect(
      withKioskParams(BASE, {
        kind: "chase",
        dwellMs: 180_000,
        idleMs: IDLE_MS,
      }),
    ).toBe(`${BASE}&kiosk=180`);
  });

  it("keeps an idle time that is not the default", () => {
    expect(
      withKioskParams(BASE, { kind: "chase", dwellMs: 60_000, idleMs: 30_000 }),
    ).toBe(`${BASE}&kiosk=60&kioskIdle=30`);
  });

  it("drops kioskIdle when the idle time goes back to the default", () => {
    expect(
      withKioskParams(`${BASE}&kiosk=60&kioskIdle=30`, {
        kind: "chase",
        dwellMs: 60_000,
        idleMs: IDLE_MS,
      }),
    ).toBe(`${BASE}&kiosk=60`);
  });

  it("removes both keys without a session, keeping every other key", () => {
    expect(
      withKioskParams(
        "https://example.test/?mode=vehicles&kiosk=20&codespaceId=ATB&kioskIdle=30",
        null,
      ),
    ).toBe(BASE);
  });

  it("returns the href unchanged when it already says so", () => {
    const href = "https://example.test/?operatorRef=ATB%3AOperator%3A1";
    expect(withKioskParams(href, null)).toBe(href);
    const running = `${BASE}&kiosk=60&kioskIdle=30`;
    expect(
      withKioskParams(running, {
        kind: "chase",
        dwellMs: 60_000,
        idleMs: 30_000,
      }),
    ).toBe(running);
  });

  it("writes a fixed view in place of a chase, leaving view to its own hook", () => {
    expect(
      withKioskParams(`${BASE}&kiosk=60&view=3d`, {
        kind: "fixed",
        camera: FIXED_CAMERA,
        dimension: "3d",
        idleMs: 30_000,
      }),
    ).toBe(`${BASE}&view=3d&kioskView=${FIXED_PARAM}&kioskIdle=30`);
  });

  it("removes a fixed view without a session", () => {
    expect(
      withKioskParams(`${BASE}&kioskView=${FIXED_PARAM}&kioskIdle=30`, null),
    ).toBe(BASE);
  });

  it("writes the mode its kind runs in, whatever the visitor is in", () => {
    const tour = { kind: "tour", dwellMs: 30_000, idleMs: IDLE_MS } as const;
    expect(withKioskParams(BASE, tour)).toBe(
      "https://example.test/?mode=situations&codespaceId=ATB&kiosk=30",
    );
    const chase = { kind: "chase", dwellMs: 60_000, idleMs: IDLE_MS } as const;
    expect(
      withKioskParams("https://example.test/?mode=situations", chase),
    ).toBe("https://example.test/?mode=vehicles&kiosk=60");
  });

  it("leaves the mode alone without a session", () => {
    expect(
      withKioskParams("https://example.test/?mode=situations&kiosk=30", null),
    ).toBe("https://example.test/?mode=situations");
  });
});

describe("step: finding a vehicle", () => {
  it("waits for the first snapshot", () => {
    const state = step(
      INITIAL_KIOSK_STATE,
      tick(T0, NO_WORLD, EMPTY_POOL),
      CONFIG,
    );
    expect(state).toBe(INITIAL_KIOSK_STATE);
    // Picked in the same tick the snapshot arrives: no "Finding…" in between.
    expect(step(INITIAL_KIOSK_STATE, tick(T0), CONFIG).phase).toEqual(
      leavingAt(T0),
    );
    expect(
      step(INITIAL_KIOSK_STATE, tick(T0, NO_WORLD, NO_MATCH_POOL), CONFIG)
        .phase,
    ).toEqual({ kind: "waiting", reason: "noMatch", since: T0 });
  });

  it("after no match, waits for a newer snapshot", () => {
    const waiting = at({ kind: "waiting", reason: "noMatch", since: T0 });
    expect(step(waiting, tick(T0 + 1_000), CONFIG)).toBe(waiting);
    const newer: CandidatePool = {
      ...POOL,
      current: {
        fetchedAt: T0 + 60_000,
        vehicles: [{ ...TARGET, lastUpdated: T0 + 59_000 }],
      },
    };
    expect(
      step(waiting, tick(T0 + 61_000, NO_WORLD, newer), CONFIG).phase.kind,
    ).toBe("leaving");
  });

  it("picks a vehicle and leaves for it", () => {
    const picking = at({ kind: "picking", misses: 2 });
    expect(step(picking, tick(T0 + 1_000), CONFIG).phase).toEqual({
      kind: "leaving",
      target: TARGET,
      since: T0 + 1_000,
      misses: 2,
    });
  });

  it("still picks from a snapshot fetched 40 s ago", () => {
    const picking = at({ kind: "picking", misses: 0 });
    expect(step(picking, tick(T0 + 40_000), CONFIG).phase.kind).toBe("leaving");
  });

  it("waits when nothing matches, keyed to that snapshot", () => {
    const picking = at({ kind: "picking", misses: 0 });
    expect(
      step(picking, tick(T0 + 1_000, NO_WORLD, NO_MATCH_POOL), CONFIG).phase,
    ).toEqual({ kind: "waiting", reason: "noMatch", since: T0 });
  });
});

describe("step: travelling", () => {
  const leaving = at({ kind: "leaving", target: TARGET, since: T0, misses: 1 });
  const arriving = at({
    kind: "arriving",
    target: TARGET,
    since: T0,
    misses: 1,
  });

  it("leaves for LEAVE_MS before flying", () => {
    expect(step(leaving, tick(T0 + LEAVE_MS - 1), CONFIG)).toBe(leaving);
    expect(step(leaving, tick(T0 + LEAVE_MS), CONFIG).phase).toEqual({
      kind: "arriving",
      target: TARGET,
      since: T0 + LEAVE_MS,
      misses: 1,
    });
  });

  it("locks on when the flight ends", () => {
    expect(
      step(arriving, { type: "arrived", now: T0 + 4_000 }, CONFIG).phase,
    ).toEqual({
      kind: "lockingOn",
      target: TARGET,
      since: T0 + 4_000,
      misses: 1,
    });
  });

  it("locks on anyway if the flight never reports its end", () => {
    expect(
      step(arriving, tick(T0 + ARRIVE_TIMEOUT_MS), CONFIG).phase.kind,
    ).toBe("lockingOn");
  });

  it("ignores a flight ending after the kiosk was paused", () => {
    const paused = at({ kind: "paused", lastInputAt: T0 });
    expect(step(paused, { type: "arrived", now: T0 + 1 }, CONFIG)).toBe(paused);
  });
});

describe("step: locking on", () => {
  const lockingOn = (misses: number, recent: string[] = []) =>
    at({ kind: "lockingOn", target: TARGET, since: T0, misses }, recent);

  it("starts the chase once the target is in the feed", () => {
    const state = step(lockingOn(0, ["x"]), tick(T0 + 2_000, IN_FEED), CONFIG);
    expect(state.phase).toEqual({
      kind: "chasing",
      target: TARGET,
      since: T0 + 2_000,
    });
    expect(state.recent).toEqual([TARGET.key, "x"]);
  });

  it("keeps recent picks unique and capped", () => {
    const many = Array.from({ length: RECENT_PICKS }, (_, i) => `k${i}`);
    const state = step(
      lockingOn(0, [...many.slice(0, 3), TARGET.key, ...many.slice(3)]),
      tick(T0 + 2_000, IN_FEED),
      CONFIG,
    );
    expect(state.recent).toHaveLength(RECENT_PICKS);
    expect(state.recent[0]).toBe(TARGET.key);
    expect(state.recent.filter((k) => k === TARGET.key)).toHaveLength(1);
  });

  it("picks again after LOCK_ON_TIMEOUT_MS, counting a miss", () => {
    const held = lockingOn(0);
    expect(step(held, tick(T0 + LOCK_ON_TIMEOUT_MS - 1), CONFIG)).toBe(held);
    const state = step(lockingOn(0), tick(T0 + LOCK_ON_TIMEOUT_MS), CONFIG);
    expect(state.phase).toEqual(leavingAt(T0 + LOCK_ON_TIMEOUT_MS, 1));
    expect(state.recent).toEqual([]);
    expect(
      step(
        lockingOn(0),
        tick(T0 + LOCK_ON_TIMEOUT_MS, NO_WORLD, NO_MATCH_POOL),
        CONFIG,
      ).phase,
    ).toEqual({ kind: "waiting", reason: "noMatch", since: T0 });
  });

  it("needs the target in the feed now, however briefly it was gone", () => {
    const held = lockingOn(0);
    expect(step(held, tick(T0 + 2_000, BRIEFLY_GONE), CONFIG)).toBe(held);
  });

  it(`waits for a new snapshot after ${MAX_MISSES} misses`, () => {
    const state = step(
      lockingOn(MAX_MISSES - 1),
      tick(T0 + LOCK_ON_TIMEOUT_MS),
      CONFIG,
    );
    expect(state.phase).toEqual({
      kind: "waiting",
      reason: "misses",
      since: T0,
    });
  });
});

describe("step: chasing", () => {
  it("chases for the dwell, then waits for a stop", () => {
    expect(step(CHASING, tick(T0 + CONFIG.dwellMs - 1, IN_FEED), CONFIG)).toBe(
      CHASING,
    );
    expect(
      step(CHASING, tick(T0 + CONFIG.dwellMs, IN_FEED), CONFIG).phase,
    ).toEqual({
      kind: "waitingForStop",
      target: TARGET,
      chaseSince: T0,
      since: T0 + CONFIG.dwellMs,
    });
  });

  it.each([
    [
      "the vehicle left the feed",
      { ...NO_WORLD, absentForMs: ABSENT_GRACE_MS },
    ],
    ["the journey ended", { ...IN_FEED, journeyEnded: true }],
    ["it stood still too long", { ...IN_FEED, stillForMs: STATIONARY_MS }],
  ])("moves on early when %s", (_, world) => {
    const later = T0 + CONFIG.dwellMs + 5_000;
    expect(step(CHASING, tick(T0 + 5_000, world), CONFIG).phase).toEqual(
      leavingAt(T0 + 5_000),
    );
    expect(step(WAITING_FOR_STOP, tick(later, world), CONFIG).phase).toEqual(
      leavingAt(later),
    );
    // With nothing to pick, it waits — and effectsOf still stops the chase.
    expect(
      step(CHASING, tick(T0 + 5_000, world, NO_MATCH_POOL), CONFIG).phase,
    ).toEqual({ kind: "waiting", reason: "noMatch", since: T0 });
  });

  it("keeps chasing a vehicle gone from the feed a little less than the grace", () => {
    const world = { ...NO_WORLD, absentForMs: ABSENT_GRACE_MS - 1_000 };
    expect(step(CHASING, tick(T0 + 59_000, world), CONFIG)).toBe(CHASING);
    expect(
      step(WAITING_FOR_STOP, tick(T0 + CONFIG.dwellMs + 59_000, world), CONFIG),
    ).toBe(WAITING_FOR_STOP);
  });

  it("keeps chasing a vehicle that has stood still a little less", () => {
    const world = { ...IN_FEED, stillForMs: STATIONARY_MS - 1 };
    expect(step(CHASING, tick(T0 + 5_000, world), CONFIG)).toBe(CHASING);
  });
});

describe("step: waiting for a stop", () => {
  const waitStart = T0 + CONFIG.dwellMs;

  it("moves on at an arrival after the wait began", () => {
    const world = { ...IN_FEED, lastArrivalAt: waitStart + 10_000 };
    expect(
      step(WAITING_FOR_STOP, tick(waitStart + 12_000, world), CONFIG).phase,
    ).toEqual(leavingAt(waitStart + 12_000));
    expect(
      step(
        WAITING_FOR_STOP,
        tick(waitStart + 12_000, world, NO_MATCH_POOL),
        CONFIG,
      ).phase,
    ).toEqual({ kind: "waiting", reason: "noMatch", since: T0 });
  });

  it("does not count an arrival from before the wait", () => {
    const world = { ...IN_FEED, lastArrivalAt: waitStart - 1 };
    expect(
      step(WAITING_FOR_STOP, tick(waitStart + 12_000, world), CONFIG),
    ).toBe(WAITING_FOR_STOP);
  });

  it("moves on at the cap with no arrival", () => {
    const cap = T0 + CONFIG.dwellMs + STOP_WAIT_CAP_MS;
    expect(step(WAITING_FOR_STOP, tick(cap - 1, IN_FEED), CONFIG)).toBe(
      WAITING_FOR_STOP,
    );
    expect(step(WAITING_FOR_STOP, tick(cap, IN_FEED), CONFIG).phase).toEqual(
      leavingAt(cap),
    );
    expect(
      step(WAITING_FOR_STOP, tick(cap, IN_FEED, NO_MATCH_POOL), CONFIG).phase
        .kind,
    ).toBe("waiting");
  });
});

describe("step: pause and resume", () => {
  const phases: KioskPhase[] = [
    { kind: "waiting", reason: "noSnapshot", since: -Infinity },
    { kind: "picking", misses: 0 },
    { kind: "leaving", target: TARGET, since: T0, misses: 0 },
    { kind: "arriving", target: TARGET, since: T0, misses: 0 },
    { kind: "lockingOn", target: TARGET, since: T0, misses: 0 },
    { kind: "chasing", target: TARGET, since: T0 },
    { kind: "waitingForStop", target: TARGET, chaseSince: T0, since: T0 },
    { kind: "paused", lastInputAt: T0 - 50_000 },
  ];

  it.each(phases.map((p) => [p.kind, p] as const))(
    "pauses on input from %s",
    (_, phase) => {
      expect(
        step(at(phase), { type: "input", now: T0 + 1 }, CONFIG).phase,
      ).toEqual({ kind: "paused", lastInputAt: T0 + 1 });
    },
  );

  it("coalesces input less than a second after the last", () => {
    const paused = at({ kind: "paused", lastInputAt: T0 });
    expect(step(paused, { type: "input", now: T0 + 999 }, CONFIG)).toBe(paused);
    expect(
      step(paused, { type: "input", now: T0 + 1_000 }, CONFIG).phase,
    ).toEqual({ kind: "paused", lastInputAt: T0 + 1_000 });
  });

  it("resumes after the idle period, picking afresh", () => {
    const paused = at({ kind: "paused", lastInputAt: T0 });
    const idle = T0 + CONFIG.idleMs;
    expect(step(paused, tick(idle - 1), CONFIG)).toBe(paused);
    expect(step(paused, tick(idle), CONFIG).phase).toEqual(leavingAt(idle));
    expect(
      step(paused, tick(idle, NO_WORLD, EMPTY_POOL), CONFIG).phase,
    ).toEqual({ kind: "waiting", reason: "noSnapshot", since: -Infinity });
  });

  it("resumes at once on resume, picking on the next tick", () => {
    const paused = at({ kind: "paused", lastInputAt: T0 });
    const resumed = step(paused, { type: "resume", now: T0 + 2_000 }, CONFIG);
    expect(resumed.phase).toEqual({ kind: "picking", misses: 0 });
    expect(step(resumed, tick(T0 + 3_000), CONFIG).phase).toEqual(
      leavingAt(T0 + 3_000),
    );
  });

  it("ignores resume when not paused", () => {
    for (const state of [CHASING, WAITING_FOR_STOP, INITIAL_KIOSK_STATE]) {
      expect(step(state, { type: "resume", now: T0 + 1 }, CONFIG)).toBe(state);
    }
  });
});

describe("effectsOf", () => {
  const paused: KioskPhase = { kind: "paused", lastInputAt: T0 };
  const picking: KioskPhase = { kind: "picking", misses: 0 };
  const leaving: KioskPhase = {
    kind: "leaving",
    target: TARGET,
    since: T0,
    misses: 0,
  };
  const arriving: KioskPhase = {
    kind: "arriving",
    target: TARGET,
    since: T0,
    misses: 0,
  };
  const lockingOn: KioskPhase = {
    kind: "lockingOn",
    target: TARGET,
    since: T0,
    misses: 0,
  };
  const chasing: KioskPhase = { kind: "chasing", target: TARGET, since: T0 };

  it("holds the camera only when paused mid-flight", () => {
    expect(effectsOf(arriving, paused)).toEqual(["holdCamera"]);
    expect(effectsOf(chasing, paused)).toEqual([]);
    expect(effectsOf(leaving, paused)).toEqual([]);
  });

  it("restores the setup and leaves the visitor's chase on resume", () => {
    // Leaving once, after the restore, wherever the resume lands: a resume
    // into `waiting` would otherwise leave the visitor's chase running under
    // "No vehicles match".
    expect(effectsOf(paused, picking)).toEqual(["restoreSetup", "leave"]);
    expect(
      effectsOf(paused, { kind: "waiting", reason: "noMatch", since: T0 }),
    ).toEqual(["restoreSetup", "leave"]);
    expect(effectsOf(paused, leaving)).toEqual(["restoreSetup", "leave"]);
  });

  it("leaves, flies and chases on the way to a vehicle", () => {
    expect(effectsOf(picking, leaving)).toEqual(["leave"]);
    expect(effectsOf(leaving, arriving)).toEqual(["flyToTarget"]);
    expect(effectsOf(lockingOn, chasing)).toEqual(["startChase"]);
  });

  it("stops the chase when a switch begins, even if nothing is found", () => {
    const waitingForStop: KioskPhase = {
      kind: "waitingForStop",
      target: TARGET,
      chaseSince: T0,
      since: T0,
    };
    expect(effectsOf(chasing, picking)).toEqual(["leave"]);
    expect(effectsOf(waitingForStop, picking)).toEqual(["leave"]);
    expect(effectsOf(lockingOn, picking)).toEqual(["leave"]);
    expect(
      effectsOf({ kind: "waiting", reason: "misses", since: T0 }, picking),
    ).toEqual([]);
    expect(effectsOf(paused, picking)).toEqual(["restoreSetup", "leave"]);
  });

  it("leaves once when a switch goes straight to the next vehicle", () => {
    const next: KioskPhase = {
      kind: "leaving",
      target: vehicle("b"),
      since: T0,
      misses: 0,
    };
    expect(effectsOf(chasing, next)).toEqual(["leave"]);
    expect(effectsOf(lockingOn, next)).toEqual(["leave"]);
    expect(
      effectsOf({ kind: "waiting", reason: "noMatch", since: T0 }, next),
    ).toEqual(["leave"]);
  });

  it("stops the chase when a switch finds nothing", () => {
    const waiting: KioskPhase = {
      kind: "waiting",
      reason: "noMatch",
      since: T0,
    };
    expect(effectsOf(chasing, waiting)).toEqual(["leave"]);
    expect(effectsOf(lockingOn, waiting)).toEqual(["leave"]);
  });

  it("restores, then leaves, when resuming straight to a vehicle", () => {
    expect(effectsOf(paused, leaving)).toEqual(["restoreSetup", "leave"]);
  });

  it("does nothing on pausing, on more input, or without a change", () => {
    expect(effectsOf(chasing, paused)).toEqual([]);
    expect(effectsOf(paused, { kind: "paused", lastInputAt: T0 + 1 })).toEqual(
      [],
    );
    expect(effectsOf(chasing, chasing)).toEqual([]);
  });
});

describe("targetOf", () => {
  it("is the target of a travelling or chasing phase, else null", () => {
    expect(targetOf({ kind: "chasing", target: TARGET, since: T0 })).toBe(
      TARGET,
    );
    expect(targetOf({ kind: "picking", misses: 0 })).toBeNull();
    expect(targetOf({ kind: "paused", lastInputAt: T0 })).toBeNull();
  });
});

describe("kioskView", () => {
  it("counts down to resuming", () => {
    const paused = at({ kind: "paused", lastInputAt: T0 });
    expect(kioskView(paused, T0 + 15_000, CONFIG)).toEqual({
      kind: "paused",
      resumesInMs: 105_000,
    });
    expect(kioskView(paused, T0 + 999_999, CONFIG)).toEqual({
      kind: "paused",
      resumesInMs: 0,
    });
  });

  it("names why it is waiting", () => {
    const view = (reason: "noSnapshot" | "noMatch" | "misses") =>
      kioskView(at({ kind: "waiting", reason, since: T0 }), T0, CONFIG);
    expect(view("noMatch")).toEqual({
      kind: "message",
      text: "No vehicles match this filter right now",
    });
    expect(view("noSnapshot")).toEqual({
      kind: "message",
      text: "Waiting for vehicles…",
    });
    expect(view("misses")).toEqual({
      kind: "message",
      text: "Waiting for vehicles…",
    });
  });

  it("shows the next vehicle while travelling", () => {
    expect(
      kioskView(
        at({ kind: "arriving", target: TARGET, since: T0, misses: 0 }),
        T0,
        CONFIG,
      ),
    ).toEqual({ kind: "travelling", target: TARGET });
  });

  it("reports progress through the dwell, full while waiting for a stop", () => {
    expect(kioskView(CHASING, T0 + 90_000, CONFIG)).toEqual({
      kind: "chasing",
      target: TARGET,
      progress: 0.5,
      waitingForStop: false,
    });
    expect(kioskView(WAITING_FOR_STOP, T0 + 200_000, CONFIG)).toEqual({
      kind: "chasing",
      target: TARGET,
      progress: 1,
      waitingForStop: true,
    });
  });
});

describe("formatCountdown", () => {
  it("is minutes and seconds, rounded up", () => {
    expect(formatCountdown(105_000)).toBe("1:45");
    expect(formatCountdown(59_001)).toBe("1:00");
    expect(formatCountdown(0)).toBe("0:00");
  });
});

describe("restoredFilter", () => {
  const box = [
    [10, 63],
    [11, 64],
  ];

  it("leaves a filter not yet set alone", () => {
    expect(restoredFilter(null, { codespaceId: "ATB" })).toBeNull();
  });

  it("puts back the kiosk's codespace and keeps the viewport", () => {
    const prev: Filter = {
      boundingBox: box,
      codespaceId: "RUT",
      operatorRef: "RUT:Operator:1",
    };
    expect(restoredFilter(prev, { codespaceId: "ATB" })).toEqual({
      boundingBox: box,
      codespaceId: "ATB",
    });
  });

  it("returns the same filter when the visitor changed nothing", () => {
    const prev: Filter = { boundingBox: box, codespaceId: "ATB" };
    expect(restoredFilter(prev, { codespaceId: "ATB" })).toBe(prev);
  });
});
