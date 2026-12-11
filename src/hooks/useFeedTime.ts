import { useEffect, useState } from "react";
import { replayNow } from "../utils/feedClock.ts";
import { Replay } from "../domain/replay.ts";

const TICK_MS = 250;

/**
 * The replay time, ticking, for display; null in the live feed. Until the
 * replay's first frame it is where the replay starts.
 */
export function useFeedTime(replay: Replay | null): number | null {
  // Kept with the replay it was read for, so a new replay shows its own start
  // at once rather than the old one's time until the next tick.
  const [read, setRead] = useState<{ replay: Replay; ms: number } | null>(null);
  useEffect(() => {
    if (!replay) return;
    const id = window.setInterval(
      () =>
        setRead({
          replay,
          ms: replayNow(replay),
        }),
      TICK_MS,
    );
    return () => window.clearInterval(id);
  }, [replay]);
  if (!replay) return null;
  return read?.replay === replay ? read.ms : replay.fromMs;
}
