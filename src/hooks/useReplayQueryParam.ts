import { useEffect } from "react";
import { Replay, withReplayQueryParams } from "../domain/replay.ts";

/**
 * Mirrors the replay into `?replay=` and `&speed=`, so the link says what is
 * on screen; `App` reads them once on load. Only these two keys are touched,
 * as `useModeQueryParam` touches only `mode`.
 */
export function useReplayQueryParam(replay: Replay | null) {
  useEffect(() => {
    const url = withReplayQueryParams(new URL(window.location.href), replay);
    if (url.toString() === window.location.href) return;
    window.history.replaceState({}, "", url.toString());
  }, [replay]);
}
