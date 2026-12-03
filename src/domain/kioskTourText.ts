import type { Affects, NationalSituation, StopRef } from "../types.ts";
import type { SituationsStatus } from "../hooks/useSituationsSubscription.ts";
import {
  isRedundant,
  pickTranslation,
} from "../components/SelectedVehiclePanel/situationText.ts";
import { activePeriodAt, headlineOf } from "./kioskTourCandidates.ts";

const MAX_LINES = 3;
const MAX_STOPS = 2;

/** Distinct non-blank names in the order given. */
function distinct(names: (string | null | undefined)[]): string[] {
  return [
    ...new Set(names.flatMap((name) => (name?.trim() ? [name.trim()] : []))),
  ];
}

/** "A, B +3": the first `max`, then how many more. */
function capped(names: string[], max: number): string {
  const more = names.length - max;
  return names.slice(0, max).join(", ") + (more > 0 ? ` +${more}` : "");
}

/**
 * The lines and stops a situation names, as "Line 81 · Bjørvika". Shown before
 * the headline, which is often only "take another train". Null when it names
 * neither.
 */
export function appliesTo(affects: Affects | null): string | null {
  if (!affects) return null;
  const journeys = affects.vehicleJourneys ?? [];
  const affectedLines = affects.affectedLines ?? [];
  const lines = distinct(
    [...affectedLines, ...journeys].map(
      ({ line }) => line?.publicCode?.trim() || line?.lineName,
    ),
  );
  const stopRefs: StopRef[] = [
    ...(affects.stopPoints ?? []),
    ...(affects.stopPlaces ?? []),
    ...[...journeys, ...affectedLines].flatMap((entry) =>
      (entry.stops ?? []).map(({ stop }) => stop),
    ),
  ];
  const stops = distinct(stopRefs.map((stop) => stop?.name));
  const parts = [
    lines.length > 0 &&
      `${lines.length === 1 ? "Line" : "Lines"} ${capped(lines, MAX_LINES)}`,
    stops.length > 0 && capped(stops, MAX_STOPS),
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** What the band says about one situation. */
export type TourText = {
  appliesTo: string | null;
  headline: string;
  body: string | null;
  /** When the period in force began; null when it gives no start. */
  sinceMs: number | null;
  /** Only above normal: the other values say nothing to a passer-by. */
  severity: "Severe" | "Very severe" | null;
  codespaceId: string | null;
};

export function tourText(situation: NationalSituation, now: number): TourText {
  const headline = headlineOf(situation);
  const body =
    [situation.description, situation.advice]
      .map(pickTranslation)
      .find((text) => !isRedundant(text, headline)) ?? null;
  const period = activePeriodAt(situation, now);
  const start =
    period && period !== "always" && period.startTime
      ? Date.parse(period.startTime)
      : NaN;
  return {
    appliesTo: appliesTo(situation.affects),
    headline: headline ?? "",
    body,
    sinceMs: Number.isNaN(start) ? null : start,
    severity:
      situation.severity === "verySevere"
        ? "Very severe"
        : situation.severity === "severe"
          ? "Severe"
          : null,
    codespaceId: situation.codespace?.codespaceId ?? null,
  };
}

/** Why nothing is on show. `held` is how many situations the feed holds. */
export function tourWaitingText(
  reason: "starting" | "noMatch",
  status: SituationsStatus,
  held: number,
): string {
  if (status === "empty") return "No situations published in this environment";
  if (status === "error" && held === 0) {
    return "Situations unavailable, retrying…";
  }
  if (status === "connecting") return "Connecting…";
  return reason === "starting"
    ? "Finding a situation…"
    : "No current situations to show";
}
