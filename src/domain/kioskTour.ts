import { INPUT_COALESCE_MS, KioskConfig } from "./kioskSchedule.ts";
import {
  EMPTY_TOUR_MEMORY,
  TourCandidate,
  TourMemory,
  pickNext,
} from "./kioskTourCandidates.ts";

/**
 * How long after its first frame the situations feed counts as complete. It
 * opens with a burst of some 35 frames within half a second, and a pick made
 * on the first would choose from 20 situations.
 */
export const FEED_SETTLE_MS = 2_000;
/** The camera's move to the next situation, long enough to follow. */
export const TOUR_FLIGHT_MS = 3_000;

/** `openedAt` is the feed's first frame, null before it. */
export function isFeedSettled(openedAt: number | null, now: number): boolean {
  return openedAt !== null && now - openedAt >= FEED_SETTLE_MS;
}

/**
 * - `waiting`: nothing on show. `starting` until the first tick on a settled
 *   feed; `noMatch` when that tick found nothing to show.
 * - `touring`: one situation, since the tick that picked it.
 * - `paused`: a visitor has the app.
 */
export type TourPhase =
  | { kind: "waiting"; reason: "starting" | "noMatch" }
  | {
      kind: "touring";
      situationNumber: string;
      since: number;
      /** Its place in the round: `position` of `total`. */
      position: number;
      total: number;
    }
  | { kind: "paused"; lastInputAt: number };

export type TourState = { phase: TourPhase; memory: TourMemory };

const STARTING: TourPhase = { kind: "waiting", reason: "starting" };

export const INITIAL_TOUR_STATE: TourState = {
  phase: STARTING,
  memory: EMPTY_TOUR_MEMORY,
};

export type TourEvent =
  | {
      type: "tick";
      now: number;
      /** `isFeedSettled`: whether `candidates` can be trusted to be all. */
      settled: boolean;
      candidates: TourCandidate[];
      /** 0 to 1, for where the run starts. */
      random: number;
    }
  /** A person touched the screen, the mouse or the keyboard. */
  | { type: "input"; now: number }
  /** A person asked it to resume now rather than after the idle period. */
  | { type: "resume"; now: number };

/**
 * The next state; `state` itself when nothing changes, so a caller can skip
 * the render.
 *
 * Every resume goes through `waiting` for a tick. The selection is cleared in
 * one commit and set in a later one, so a resume that picks the situation
 * already selected still frames it again after the visitor moved the map.
 */
export function tourStep(
  state: TourState,
  event: TourEvent,
  config: KioskConfig,
): TourState {
  const { phase } = state;
  switch (event.type) {
    case "input":
      return phase.kind === "paused" &&
        event.now - phase.lastInputAt < INPUT_COALESCE_MS
        ? state
        : { ...state, phase: { kind: "paused", lastInputAt: event.now } };
    case "resume":
      return phase.kind === "paused" ? { ...state, phase: STARTING } : state;
    case "tick":
      return tick(state, event, config);
  }
}

function tick(
  state: TourState,
  { now, settled, candidates, random }: Extract<TourEvent, { type: "tick" }>,
  config: KioskConfig,
): TourState {
  const { phase, memory } = state;
  if (phase.kind === "paused") {
    return now - phase.lastInputAt >= config.idleMs
      ? { ...state, phase: STARTING }
      : state;
  }
  // The memory is kept: a feed that is refilling has not lost what it lacks.
  if (!settled) return withWaiting(state, "starting");
  if (
    phase.kind === "touring" &&
    now - phase.since < config.dwellMs &&
    candidates.some((c) => c.situationNumber === phase.situationNumber)
  ) {
    return state;
  }
  const pick = pickNext(candidates, memory, now, random);
  if (!pick) return withWaiting(state, "noMatch");
  const { situationNumber, position, total } = pick;
  return {
    phase: { kind: "touring", situationNumber, since: now, position, total },
    memory: pick.memory,
  };
}

function withWaiting(
  state: TourState,
  reason: "starting" | "noMatch",
): TourState {
  return state.phase.kind === "waiting" && state.phase.reason === reason
    ? state
    : { ...state, phase: { kind: "waiting", reason } };
}

export type TourEffect =
  /** Put the run's own mode, filter and layers back. */
  | "restoreSetup"
  /** Select the phase's situation; the map frames it. */
  | "select"
  | "clearSelection"
  /** Stop the flight where it is, for the visitor who interrupted it. */
  | "holdCamera";

/** What a transition does, in order. */
export function tourEffectsOf(prev: TourPhase, next: TourPhase): TourEffect[] {
  if (prev.kind === "paused") {
    return next.kind === "paused" ? [] : ["clearSelection", "restoreSetup"];
  }
  if (next.kind === "paused") {
    return prev.kind === "touring" &&
      next.lastInputAt - prev.since < TOUR_FLIGHT_MS
      ? ["holdCamera"]
      : [];
  }
  if (next.kind === "touring") {
    return prev.kind === "touring" &&
      prev.situationNumber === next.situationNumber
      ? []
      : ["select"];
  }
  return prev.kind === "touring" ? ["clearSelection"] : [];
}
