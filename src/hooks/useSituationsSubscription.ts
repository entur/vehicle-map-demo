import { FormattedExecutionResult } from "graphql-ws";
import { useEffect, useRef, useState } from "react";
import { NationalSituation } from "../types.ts";
import {
  SITUATION_FIELDS_FRAGMENT,
  SITUATION_QA_FIELDS_FRAGMENT,
} from "./situationFragments.ts";
import { useConfig } from "../config/ConfigContext.ts";
import { retiredSituations } from "../domain/situationFeed.ts";
import { graphqlRequest } from "../utils/graphqlRequest.ts";
import { keepSubscribed } from "../utils/keepSubscribed.ts";
import { useRequestHeaders } from "./useRequestHeaders.ts";
import { useSubscriptionClient } from "./useSubscriptionClient.ts";

type SubscriptionData = {
  situations: NationalSituation[];
};

const subscriptionQuery = `
  ${SITUATION_FIELDS_FRAGMENT}
  ${SITUATION_QA_FIELDS_FRAGMENT}

  subscription {
    situations {
      ...SituationFields
      ...SituationQaFields
    }
  }
`;

/** Everything the server serves now, by number alone: about 50 KB on dev. */
const servedQuery = `
  query {
    situations {
      situationNumber
    }
  }
`;

/** How often held situations are checked against what the server serves. */
const PRUNE_INTERVAL_MS = 5 * 60_000;
/** How long after the subscription goes down it is opened again. */
const REOPEN_MS = 30_000;

/**
 * How long to wait for the opening snapshot before concluding the environment
 * simply has no situations. The live feed delivers its first frame in well
 * under a second; an environment without any delivers nothing at all.
 */
const EMPTY_AFTER_MS = 5000;

export type SituationsStatus = "connecting" | "live" | "empty" | "error";

export type SituationsFeed = {
  situations: NationalSituation[];
  status: SituationsStatus;
  /** Epoch ms of the most recent frame, or null before the first one. */
  lastUpdated: number | null;
  /**
   * Epoch ms of the first frame since the feed was enabled, or null before
   * it. The opening snapshot is many frames, so this tells how long the feed
   * has had to become complete. A reopening does not change it.
   */
  openedAt: number | null;
};

const CLOSED_FEED: SituationsFeed = {
  situations: [],
  status: "connecting",
  lastUpdated: null,
  openedAt: null,
};

const inOrder = (byNumber: Map<string, NationalSituation>) =>
  [...byNumber.values()].sort((a, b) =>
    a.situationNumber.localeCompare(b.situationNumber),
  );

/**
 * The national situations feed.
 *
 * The subscription is opened unfiltered — the whole set is some 700 items, and
 * the stats and facet counts have to be computed over all of it. Each frame
 * carries up to `bufferSize` situations; entries are keyed by `situationNumber`
 * and the latest one wins.
 *
 * There is deliberately no TTL and no CacheMap. Unlike vehicles, situations do
 * not go stale by age: the server retires them, and everything it serves has
 * `progress: open`. The subscription never says that one was retired, though,
 * so every PRUNE_INTERVAL_MS the held ones are checked against the server's
 * own list, and those it lacks are dropped.
 *
 * A subscription that goes down is opened again after REOPEN_MS, for as long
 * as the feed is enabled, and what is held stays meanwhile.
 */
export function useSituationsSubscription(enabled: boolean): SituationsFeed {
  const [feed, setFeed] = useState<SituationsFeed>(CLOSED_FEED);

  const byNumber = useRef<Map<string, NationalSituation>>(new Map());
  const arrivedAt = useRef<Map<string, number>>(new Map());

  const subscriptionClient = useSubscriptionClient();
  const endpoint = useConfig()["vehicle-positions-graphql-endpoint"];
  const requestHeaders = useRequestHeaders();

  useEffect(() => {
    if (!enabled) return;

    byNumber.current = new Map();
    arrivedAt.current = new Map();

    const emptyTimer = setTimeout(() => {
      setFeed((previous) =>
        previous.status === "connecting"
          ? { ...previous, status: "empty" }
          : previous,
      );
    }, EMPTY_AFTER_MS);

    const stop = keepSubscribed<
      FormattedExecutionResult<SubscriptionData, unknown>
    >({
      open: () =>
        subscriptionClient.iterate<SubscriptionData>({
          query: subscriptionQuery,
        }),
      onEvent: (event) => {
        const incoming = event?.data?.situations ?? [];
        if (incoming.length === 0) return;

        clearTimeout(emptyTimer);
        const now = Date.now();
        for (const situation of incoming) {
          byNumber.current.set(situation.situationNumber, situation);
          arrivedAt.current.set(situation.situationNumber, now);
        }

        const situations = inOrder(byNumber.current);
        setFeed((previous) => ({
          situations,
          status: "live",
          lastUpdated: now,
          openedAt: previous.openedAt ?? now,
        }));
      },
      onDown: (error) => {
        if (error) console.error("Situations subscription error:", error);
        // Keep whatever arrived — a dropped stream should not blank the panel.
        setFeed((previous) => ({ ...previous, status: "error" }));
      },
      retryMs: REOPEN_MS,
    });

    return () => {
      clearTimeout(emptyTimer);
      stop();
      // Reset rather than freeze when the feed is disabled: keeping the last
      // frames would present a stale snapshot as live on returning. Done as
      // the subscription ends, not as a reaction to it.
      byNumber.current = new Map();
      arrivedAt.current = new Map();
      setFeed(CLOSED_FEED);
    };
  }, [subscriptionClient, enabled]);

  // Its own effect, so nothing it depends on can reopen the subscription.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    const prune = async () => {
      const requestedAt = Date.now();
      try {
        const { situations } = await graphqlRequest<{
          situations: { situationNumber: string }[];
        }>({
          url: endpoint,
          query: servedQuery,
          headers: requestHeaders,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (situations.length === 0 && byNumber.current.size > 0) {
          console.warn("Situations: the server's list is empty; keeping all");
        }
        const retired = retiredSituations(
          arrivedAt.current,
          situations.map((situation) => situation.situationNumber),
          requestedAt,
        );
        if (retired.length === 0) return;
        for (const situationNumber of retired) {
          byNumber.current.delete(situationNumber);
          arrivedAt.current.delete(situationNumber);
        }
        const kept = inOrder(byNumber.current);
        setFeed((previous) => ({ ...previous, situations: kept }));
      } catch (error) {
        // The next check tries again. An abort is a teardown, not a failure.
        if (!controller.signal.aborted) {
          console.warn("Situations: check for retired ones failed", error);
        }
      }
    };
    const id = window.setInterval(prune, PRUNE_INTERVAL_MS);

    return () => {
      window.clearInterval(id);
      controller.abort();
    };
  }, [endpoint, requestHeaders, enabled]);

  return feed;
}
