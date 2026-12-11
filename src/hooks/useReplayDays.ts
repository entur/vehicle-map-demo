import { useEffect, useState } from "react";
import { useConfig } from "../config/ConfigContext.ts";
import { graphqlRequest } from "../utils/graphqlRequest.ts";

export type ReplayDays =
  | { state: "loading" }
  | { state: "loaded"; days: string[] }
  | { state: "failed"; message: string };

/**
 * The days siri-vm-replay can replay, oldest first, asked for once when
 * `enabled` first turns true. New days are written once a day, so a page
 * open across a day keeps yesterday's list.
 */
export function useReplayDays(enabled: boolean): ReplayDays {
  const url = useConfig()["vehicle-replay-graphql-endpoint"];
  const [days, setDays] = useState<ReplayDays>({ state: "loading" });
  const [asked, setAsked] = useState(false);
  if (enabled && !asked) setAsked(true);

  useEffect(() => {
    if (!asked || !url) return;
    const controller = new AbortController();
    graphqlRequest<{ days: string[] }>({
      url,
      query: "{ days }",
      signal: controller.signal,
    })
      .then((data) => setDays({ state: "loaded", days: data.days }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setDays({
          state: "failed",
          message: error instanceof Error ? error.message : String(error),
        });
      });
    return () => controller.abort();
  }, [asked, url]);

  return url
    ? days
    : { state: "failed", message: "No replay endpoint is configured" };
}
