import {
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { Filter, NationalSituation } from "../types.ts";
import { ViewDimension, parseViewDimension } from "../domain/viewDimension.ts";
import {
  DEFAULT_TOUR_DWELL_MS,
  IDLE_MS,
  KioskConfig,
  TourKioskSettings,
} from "../domain/kioskSchedule.ts";
import {
  INITIAL_TOUR_STATE,
  TourEvent,
  TourPhase,
  isFeedSettled,
  tourEffectsOf,
  tourStep,
} from "../domain/kioskTour.ts";
import { tourCandidates } from "../domain/kioskTourCandidates.ts";
import { KioskSetup, devIdleOverride, readSetup } from "./useKiosk.ts";
import { useKioskInput } from "./useKioskInput.ts";

const TICK_MS = 1000;

/** What a tour puts back when it resumes after a visitor. */
export type TourSetup = KioskSetup & { dimension: ViewDimension };

/** The app's own state changes, which `MapView` provides. */
export type TourActions = {
  /** Situations mode, nothing selected. */
  leave: () => void;
  /** Select a situation, which the map then frames, or none. */
  select: (situationNumber: string | null) => void;
  restore: (setup: TourSetup) => void;
};

type UseTourKioskArgs = {
  /** From `useKioskSession`; null turns it off. A new `id` starts a fresh run. */
  session: (TourKioskSettings & { id: number }) | null;
  beginSession: (settings: TourKioskSettings) => void;
  endSession: () => void;
  mapRef: RefObject<MapLibreMap | null>;
  /** The situations the map draws now (`partitionByMappability`). */
  mapped: NationalSituation[];
  /** The feed's first frame, or null before it. */
  openedAt: number | null;
  actions: TourActions;
  /** Read when a run starts: what it restores on every resume. */
  currentSetup: Omit<KioskSetup, "filter">;
};

/**
 * The dimension is read from the URL like the filter: on a cold load the
 * app's own state is filled from it only after the first render.
 */
function readTourSetup(currentSetup: Omit<KioskSetup, "filter">): TourSetup {
  return {
    ...readSetup(currentSetup),
    dimension: parseViewDimension(
      new URLSearchParams(window.location.search).get("view"),
    ),
  };
}

/**
 * Runs the situations tour: ticks the state machine in `kioskTour.ts` once a
 * second with what may be shown, pauses it on any input, and performs the
 * effects of each transition. It never moves the camera to a situation:
 * selecting one is enough, and `SituationLayers` frames it as for a person.
 */
export function useTourKiosk({
  session,
  beginSession,
  endSession,
  mapRef,
  mapped,
  openedAt,
  actions,
  currentSetup,
}: UseTourKioskArgs): {
  /** Null when no tour exists. */
  phase: TourPhase | null;
  config: KioskConfig;
  /** The filter the run restores. */
  setupFilter: Partial<Filter>;
  resume: () => void;
  start: (dwellMs: number, idleMs: number) => void;
  stop: () => void;
} {
  const sessionId = session?.id ?? null;
  const enabled = sessionId !== null;
  const dwellMs = session?.dwellMs ?? DEFAULT_TOUR_DWELL_MS;
  const idleMs = session?.idleMs ?? IDLE_MS;
  const config = useMemo<KioskConfig>(
    () => ({ dwellMs, idleMs: devIdleOverride() ?? idleMs }),
    [dwellMs, idleMs],
  );
  const [setup, setSetup] = useState<TourSetup>(() =>
    readTourSetup(currentSetup),
  );
  const [state, setState] = useState(INITIAL_TOUR_STATE);
  // A new run starts from scratch with the setup in force at its start.
  // Adjusted during render, so no frame shows the last run's state.
  const [runId, setRunId] = useState(sessionId);
  if (sessionId !== runId) {
    setRunId(sessionId);
    setState(INITIAL_TOUR_STATE);
    if (sessionId !== null) setSetup(readTourSetup(currentSetup));
  }

  const stateRef = useRef(state);
  const liveRun = useRef<number | null>(null);
  const latest = useRef({ actions, setup, mapped, openedAt });
  useEffect(() => {
    latest.current = { actions, setup, mapped, openedAt };
  });

  useEffect(() => {
    if (sessionId === null) return;
    liveRun.current = sessionId;
    stateRef.current = INITIAL_TOUR_STATE;
    return () => {
      if (liveRun.current === sessionId) liveRun.current = null;
    };
  }, [sessionId]);

  const send = useCallback(
    (event: TourEvent) => {
      if (sessionId === null || liveRun.current !== sessionId) return;
      const prev = stateRef.current;
      const next = tourStep(prev, event, config);
      if (next === prev) return;
      stateRef.current = next;
      setState(next);
      const { actions, setup } = latest.current;
      for (const effect of tourEffectsOf(prev.phase, next.phase)) {
        switch (effect) {
          case "select":
            if (next.phase.kind === "touring") {
              actions.select(next.phase.situationNumber);
            }
            break;
          case "clearSelection":
            actions.select(null);
            break;
          case "holdCamera":
            mapRef.current?.stop();
            break;
          case "restoreSetup":
            actions.restore(setup);
            break;
        }
      }
    },
    [sessionId, config, mapRef],
  );

  // The setup is in force from the start of a run, as on every resume.
  // `setup` is new for every run.
  useEffect(() => {
    if (enabled) latest.current.actions.restore(setup);
  }, [enabled, setup]);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const { mapped, openedAt, setup } = latest.current;
      send({
        type: "tick",
        now,
        settled: isFeedSettled(openedAt, now),
        candidates: tourCandidates(
          mapped,
          setup.filter.codespaceId ?? null,
          now,
        ),
        random: Math.random(),
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [enabled, send]);

  const onInput = useCallback(
    () => send({ type: "input", now: Date.now() }),
    [send],
  );
  useKioskInput(enabled, onInput);

  // Lets the Playwright tests see the phase. Development builds only. Written
  // only while a run exists, so it does not clear the other kiosks'.
  const phaseKind = state.phase.kind;
  useEffect(() => {
    if (!import.meta.env.DEV || !enabled) return;
    const w = window as unknown as { __kiosk?: { phase: string } };
    w.__kiosk = { phase: phaseKind };
    return () => {
      w.__kiosk = undefined;
    };
  }, [enabled, phaseKind]);

  const resume = useCallback(
    () => send({ type: "resume", now: Date.now() }),
    [send],
  );

  // As in the other kiosks, a start drops what the person had selected, and a
  // stop cuts the run's callbacks off at once.
  const start = useCallback(
    (dwellMs: number, idleMs: number) => {
      latest.current.actions.leave();
      beginSession({ kind: "tour", dwellMs, idleMs });
    },
    [beginSession],
  );
  const stop = useCallback(() => {
    if (sessionId === null) return;
    liveRun.current = null;
    latest.current.actions.leave();
    endSession();
  }, [sessionId, endSession]);

  return {
    phase: enabled ? state.phase : null,
    config,
    setupFilter: setup.filter,
    resume,
    start,
    stop,
  };
}
