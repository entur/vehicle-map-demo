import { FormattedExecutionResult } from "graphql-ws";
import { Data, Filter, MapViewOptions, VehicleUpdate } from "../types.ts";
import { useEffect, useRef, useState } from "react";
import { CacheMap } from "../utils/CacheMap.ts";
import { useSubscriptionClient } from "./useSubscriptionClient.ts";
import { useConfig } from "../config/ConfigContext.ts";
import { replaySubscriptionClientFor } from "./subscriptionClient.ts";
import { keepSubscribed } from "../utils/keepSubscribed.ts";
import { feedClock, setFeedClock } from "../utils/feedClock.ts";
import {
  clockFromFrame,
  FeedClock,
  feedTimeAt,
  LIVE_CLOCK,
  Replay,
  vehicleTtlMs,
} from "../domain/replay.ts";

/** How soon a replay that went down is subscribed to again. */
const REPLAY_RETRY_MS = 2000;

/**
 * The fields of a vehicle, the same in the live subscription and the replay:
 * siri-vm-replay takes the live API's query, with `from` and `speed` added.
 */
const VEHICLE_FIELDS = `
      vehicleId
      codespace {
        codespaceId
      }
      operator {
        operatorRef
        name
      }
      lastUpdated
      mode
      delay
      destinationName
      line {
        lineRef
        lineName
        publicCode
        presentation {
          colour
          textColour
        }
      }
      location {
        latitude
        longitude
      }
      serviceJourney {
        id
        date
      }
      occupancyStatus
      bearing
`;

const subscriptionQuery = `
  subscription($minLat: Float!, $minLon: Float!, $maxLat: Float!, $maxLon: Float!, $codespaceId: String, $operatorRef: String, $maxDataAge: Duration) {
    vehicles (boundingBox: {minLat: $minLat, minLon: $minLon, maxLat: $maxLat, maxLon: $maxLon}, codespaceId: $codespaceId, operatorRef: $operatorRef, maxDataAge: $maxDataAge, includeInvalidLocations: true) {${VEHICLE_FIELDS}    }
  }
`;

const replayQuery = `
  subscription($minLat: Float!, $minLon: Float!, $maxLat: Float!, $maxLon: Float!, $codespaceId: String, $operatorRef: String, $maxDataAge: Duration, $from: DateTime!, $speed: Float) {
    vehicles (boundingBox: {minLat: $minLat, minLon: $minLon, maxLat: $maxLat, maxLon: $maxLon}, codespaceId: $codespaceId, operatorRef: $operatorRef, maxDataAge: $maxDataAge, includeInvalidLocations: true, from: $from, speed: $speed) {${VEHICLE_FIELDS}    }
  }
`;

const filterVehicles = (filter: Filter | null, vehicles: VehicleData[]) => {
  if (!filter) {
    return vehicles;
  }

  return vehicles.filter((vehicle) => {
    const inBoundingBox =
      vehicle.vehicleUpdate.location.latitude > filter.boundingBox[0][1] &&
      vehicle.vehicleUpdate.location.latitude < filter.boundingBox[1][1] &&
      vehicle.vehicleUpdate.location.longitude > filter.boundingBox[0][0] &&
      vehicle.vehicleUpdate.location.longitude < filter.boundingBox[1][0];

    const inCodespace =
      !filter.codespaceId ||
      vehicle.vehicleUpdate.codespace.codespaceId === filter.codespaceId;

    const inOperatorRef =
      !filter.operatorRef ||
      vehicle.vehicleUpdate.operator.operatorRef === filter.operatorRef;

    return inOperatorRef && inBoundingBox && inCodespace;
  });
};

export type VehicleData = {
  vehicleId: string;
  vehicleUpdate: VehicleUpdate;
  trace: number[][];
};

/**
 * The vehicles in the filter's box: from the live subscription, or with a
 * `replay` from siri-vm-replay where one is configured. A replay link where
 * none is configured shows the live feed.
 */
export const useVehiclePositionsData = (
  filter: Filter | null,
  mapViewOptions: MapViewOptions,
  enabled: boolean,
  replay: Replay | null,
) => {
  const map = useRef<CacheMap<string, VehicleData>>(new CacheMap());
  const [data, setData] = useState<VehicleData[]>([]);
  const subscription =
    useRef<AsyncIterableIterator<FormattedExecutionResult<Data, unknown>>>(
      null,
    );

  const subscriptionClient = useSubscriptionClient();
  const replayClient = replaySubscriptionClientFor(useConfig());
  const playing = replayClient ? replay : null;
  // What the cache holds vehicles from. Another source empties it, so that
  // live vehicles do not stay on in a replay, nor one replay's in another.
  const source = playing ? `${playing.fromMs}@${playing.speed}` : "live";
  const heldSource = useRef(source);
  // Where the replay has got to. The subscription is opened again whenever
  // the map moves or the connection drops, and goes on from here rather than
  // from the replay's start.
  const replayClock = useRef<FeedClock | null>(null);

  useEffect(() => {
    if (subscription.current?.return) {
      subscription.current.return();
    }

    // A frame already resolved in the iterator's queue when `.return()` is
    // called above can still run one more loop iteration; `cancelled` closes
    // that hole so no data reaches state after this effect is torn down.
    let cancelled = false;

    if (heldSource.current !== source) {
      heldSource.current = source;
      replayClock.current = null;
      if (map.current.size > 0) {
        map.current = new CacheMap();
        setData([]);
      }
    }
    setFeedClock(playing ? (replayClock.current ?? LIVE_CLOCK) : LIVE_CLOCK);

    if (!enabled || !filter?.boundingBox) {
      // Guarded so the disabled branch is idempotent: `CaptureBoundingBox`
      // keeps writing bounding boxes (and therefore re-running this effect)
      // while disabled, and resetting unconditionally would allocate a new
      // CacheMap and call `setData([])` with a new array identity on every
      // one of those re-runs, re-rendering the whole vehicles prop tree for
      // nothing.
      if (map.current.size > 0) {
        // A fresh instance rather than `.clear()`: CacheMap extends Map and
        // overrides `delete` to cancel each entry's timeout, but does not
        // override `clear`, so clearing would drop the entries and leave the
        // timers pending. Mirrors how useSituationsSubscription resets.
        map.current = new CacheMap();
        setData([]);
      }
      return () => {
        cancelled = true;
      };
    }

    const boundingBoxParams = {
      minLon: filter.boundingBox[0][0],
      minLat: filter.boundingBox[0][1],
      maxLon: filter.boundingBox[1][0],
      maxLat: filter.boundingBox[1][1],
    };

    const maxDataAge = filter?.maxDataAge ? filter?.maxDataAge : 30; // default 30 seconds

    const variables = {
      ...boundingBoxParams,
      ...(filter?.codespaceId && { codespaceId: filter.codespaceId }),
      ...(filter?.operatorRef && { operatorRef: filter.operatorRef }),
      maxDataAge: `PT${maxDataAge}S`,
    };

    const onFrame = (event: FormattedExecutionResult<Data, unknown>) => {
      if (playing) {
        const clock = clockFromFrame(
          event.extensions,
          playing.speed,
          Date.now(),
        );
        if (clock) {
          replayClock.current = clock;
          setFeedClock(clock);
        }
      }
      const clock = feedClock();
      event?.data?.vehicles.forEach((vehicle) => {
        // `location` itself is nullable in the schema and everything
        // downstream dereferences it, so that check stays. The coordinates
        // are checked against null rather than for truthiness: latitude or
        // longitude of exactly 0 is the most common invalid position the
        // feed carries, and a truthiness test would discard precisely the
        // vehicles `includeInvalidLocations: true` was turned on to show.
        if (
          vehicle.location &&
          vehicle.location.latitude != null &&
          vehicle.location.longitude != null
        ) {
          let trace = map.current.get(
            vehicle.vehicleId + "_" + vehicle.serviceJourney.id,
          )?.trace;

          if (mapViewOptions.showVehicleTraces) {
            if (!trace) {
              trace = [];
            }

            trace.push([vehicle.location.longitude, vehicle.location.latitude]);
          } else {
            trace = [];
          }

          map.current.set(
            vehicle.vehicleId + "_" + vehicle.serviceJourney.id,
            {
              vehicleId: vehicle.vehicleId + "_" + vehicle.serviceJourney.id,
              vehicleUpdate: vehicle,
              trace,
            },
            vehicleTtlMs(
              Date.parse(vehicle.lastUpdated),
              maxDataAge,
              clock,
              Date.now(),
            ),
          );
        }
      });
      setData(filterVehicles(filter, Array.from(map.current.values())));
    };

    if (playing && replayClient) {
      const stop = keepSubscribed({
        open: () =>
          replayClient.iterate<Data>({
            query: replayQuery,
            variables: {
              ...variables,
              from: new Date(
                replayClock.current
                  ? feedTimeAt(replayClock.current, Date.now())
                  : playing.fromMs,
              ).toISOString(),
              speed: playing.speed,
            },
          }),
        onEvent: (event) => {
          if (!cancelled) onFrame(event);
        },
        onDown: (error) =>
          console.warn(
            "Vehicle replay went down; subscribing again from where it had got to",
            error,
          ),
        retryMs: REPLAY_RETRY_MS,
      });
      return () => {
        cancelled = true;
        stop();
      };
    }

    subscription.current = subscriptionClient.iterate<Data>({
      query: subscriptionQuery,
      variables,
    });
    const subscribe = async () => {
      for await (const event of subscription.current!) {
        if (cancelled) break;
        onFrame(event);
      }
    };
    subscribe();

    return () => {
      cancelled = true;
      subscription.current?.return?.();
    };
  }, [
    filter,
    subscriptionClient,
    mapViewOptions,
    enabled,
    playing,
    replayClient,
    source,
  ]);
  return data;
};
