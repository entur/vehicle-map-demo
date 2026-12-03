import type { NationalSituation, ValidityPeriod } from "../types.ts";
import { pickTranslation } from "../components/SelectedVehiclePanel/situationText.ts";
import { matchesCodespace } from "./situationFilter.ts";

function timestamp(iso: string | null): number | null {
  const value = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(value) ? null : value;
}

/** The one line that says what a situation is: its summary, else its description. */
export function headlineOf(situation: NationalSituation): string | null {
  return (
    pickTranslation(situation.summary) ?? pickTranslation(situation.description)
  );
}

/**
 * The validity period in force at `now`; of several, the one that started
 * last. A missing start or end is unbounded. "always" for a situation that
 * publishes no period, null when it is not in force.
 */
export function activePeriodAt(
  situation: NationalSituation,
  now: number,
): ValidityPeriod | "always" | null {
  const periods = situation.validityPeriods ?? [];
  if (periods.length === 0) return "always";
  const start = (period: ValidityPeriod) =>
    timestamp(period.startTime) ?? -Infinity;
  return periods
    .filter(
      (period) =>
        start(period) <= now && now <= (timestamp(period.endTime) ?? Infinity),
    )
    .reduce<ValidityPeriod | null>(
      (latest, period) =>
        latest === null || start(period) > start(latest) ? period : latest,
      null,
    );
}

/**
 * The numbers of the situations a tour may show now: in the codespace, in
 * force, and with something to read. `mapped` is the half of the situations
 * the map draws (`partitionByMappability`).
 */
export function tourCandidates(
  mapped: NationalSituation[],
  codespaceId: string | null,
  now: number,
): string[] {
  return mapped
    .filter(
      (situation) =>
        matchesCodespace(situation, codespaceId) &&
        activePeriodAt(situation, now) !== null &&
        headlineOf(situation) !== null,
    )
    .map((situation) => situation.situationNumber);
}

/**
 * The situation to show next, or null when there is none: any candidate, each
 * as likely as the others, but not the one shown last while there is another.
 * `random` is in [0, 1), passed in so the choice can be tested.
 */
export function pickNext(
  candidates: string[],
  lastShown: string | null,
  random: number,
): string | null {
  const others = candidates.filter((id) => id !== lastShown);
  const from = others.length > 0 ? others : candidates;
  return from[Math.floor(random * from.length)] ?? null;
}
