/**
 * A replay of a past day's vehicles, from yggdrasil's siri-vm-replay: the live
 * `vehicles` subscription with `from`, the moment to start at, and `speed`.
 *
 * Each replay frame carries `extensions.replayTime`. From it the map keeps a
 * feed clock, the time the vehicles on the map are at, which everything that
 * compares a vehicle's `lastUpdated` with the time now must read instead of
 * `Date.now()`; in the live feed the feed clock is the wall clock.
 */
export type Replay = {
  /** Where the replay starts, epoch milliseconds. */
  fromMs: number;
  /** How many times as fast as the vehicles moved. */
  speed: number;
};

/** The server's limit. */
export const MAX_REPLAY_SPEED = 1000;

/**
 * `?replay=2026-12-10T07:30Z&speed=5`: the replay a link asks for, or null for
 * the live feed. A time the browser cannot read, or a speed out of range, is
 * the live feed and the default speed respectively, not an error page.
 */
export function replayFromQueryParams(params: URLSearchParams): Replay | null {
  const from = params.get("replay");
  if (!from) return null;
  // A `+01:00` typed into a link arrives as a space.
  const fromMs = Date.parse(from.replace(" ", "+"));
  if (Number.isNaN(fromMs)) return null;
  const speed = Number(params.get("speed") ?? 1);
  return {
    fromMs,
    speed: speed > 0 && speed <= MAX_REPLAY_SPEED ? speed : 1,
  };
}

/**
 * The replay time at one wall-clock moment, as the last frame gave it: the
 * replay moves on from there at its speed.
 */
export type FeedClock = {
  feedMs: number;
  wallMs: number;
  speed: number;
};

/** The live feed's clock: the wall clock. */
export const LIVE_CLOCK: FeedClock = { feedMs: 0, wallMs: 0, speed: 1 };

export function feedTimeAt(clock: FeedClock, wallMs: number): number {
  return clock === LIVE_CLOCK
    ? wallMs
    : clock.feedMs + (wallMs - clock.wallMs) * clock.speed;
}

/** The clock a replay frame sets, or null when the frame has no replay time. */
export function clockFromFrame(
  extensions: unknown,
  speed: number,
  wallMs: number,
): FeedClock | null {
  const replayTime = (extensions as { replayTime?: unknown } | undefined)
    ?.replayTime;
  if (typeof replayTime !== "string") return null;
  const feedMs = Date.parse(replayTime);
  return Number.isNaN(feedMs) ? null : { feedMs, wallMs, speed };
}

/**
 * How long, in wall-clock milliseconds, a vehicle stays on the map: until it
 * is `maxDataAgeS` old in feed time, which a replay at speed 5 reaches five
 * times as fast.
 */
export function vehicleTtlMs(
  lastUpdatedMs: number,
  maxDataAgeS: number,
  clock: FeedClock,
  wallMs: number,
): number {
  const age = feedTimeAt(clock, wallMs) - lastUpdatedMs;
  return Math.max(0, maxDataAgeS * 1000 - age) / clock.speed;
}

/** The speeds the replay tool offers. */
export const REPLAY_SPEEDS = [1, 2, 5, 10, 30, 60];

/**
 * `url` with the replay's `replay` and `speed`, or without them for the live
 * feed. The time is written in UTC to the second, as a link is read.
 */
export function withReplayQueryParams(url: URL, replay: Replay | null): URL {
  const next = new URL(url);
  if (replay) {
    next.searchParams.set(
      "replay",
      new Date(Math.floor(replay.fromMs / 1000) * 1000)
        .toISOString()
        .replace(".000Z", "Z"),
    );
    next.searchParams.set("speed", String(replay.speed));
  } else {
    next.searchParams.delete("replay");
    next.searchParams.delete("speed");
  }
  return next;
}

/** `ms`'s date in the browser's time zone, YYYY-MM-DD, as siri-vm-replay lists days. */
export function localDateOf(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Minutes since local midnight. */
export function minutesIntoLocalDay(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

/** A YYYY-MM-DD date and minutes since its local midnight, as epoch milliseconds. */
export function localTimeOn(date: string, minutes: number): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(
    year,
    month - 1,
    day,
    Math.floor(minutes / 60),
    minutes % 60,
  ).getTime();
}
