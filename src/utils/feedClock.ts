import { FeedClock, feedTimeAt, LIVE_CLOCK, Replay } from "../domain/replay.ts";

/**
 * The feed clock of the vehicles on the map, set by `useVehiclePositionsData`
 * from each replay frame and back to the wall clock in the live feed. One per
 * page, as there is one vehicle feed: a module value rather than context, so
 * that the per-frame code reading it (vehicle features, the schedule ghost's
 * animation frame) does not re-render on every replay frame.
 */
let clock: FeedClock = LIVE_CLOCK;

export function setFeedClock(next: FeedClock) {
  clock = next;
}

export function feedClock(): FeedClock {
  return clock;
}

/** The time the vehicles on the map are at: `Date.now()` in the live feed. */
export function feedNow(): number {
  return feedTimeAt(clock, Date.now());
}

/** Where `replay` has got to: its start until its first frame. */
export function replayNow(replay: Replay): number {
  return clock === LIVE_CLOCK ? replay.fromMs : feedNow();
}
