import type { NationalSituation, ValidityPeriod } from "../types.ts";
import { pickTranslation } from "../components/SelectedVehiclePanel/situationText.ts";
import { matchesCodespace } from "./situationFilter.ts";

/** What choosing the next situation needs to know about one. */
export type TourCandidate = {
  situationNumber: string;
  codespaceId: string | null;
  headline: string;
  /** Epoch ms, or null when the feed gives no usable creation time. */
  createdAt: number | null;
};

/** What a tour has shown; kept for the whole run, pauses included. */
export type TourMemory = {
  /** Groups shown in the current round. */
  shownGroups: string[];
  /** When each situation was last picked, epoch ms. */
  lastShownAt: Record<string, number>;
  /** The codespace shown last, "" for none given; null before the first pick. */
  lastCodespace: string | null;
};

export const EMPTY_TOUR_MEMORY: TourMemory = {
  shownGroups: [],
  lastShownAt: {},
  lastCodespace: null,
};

export type TourPick = {
  situationNumber: string;
  /** Groups shown in this round, this one included. */
  position: number;
  /** Groups in this round. */
  total: number;
  memory: TourMemory;
};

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
 * The situations a tour may show now: in the codespace, in force, and with
 * something to read. `mapped` is the half of the situations the map draws
 * (`partitionByMappability`).
 */
export function tourCandidates(
  mapped: NationalSituation[],
  codespaceId: string | null,
  now: number,
): TourCandidate[] {
  return mapped.flatMap((situation) => {
    if (!matchesCodespace(situation, codespaceId)) return [];
    if (activePeriodAt(situation, now) === null) return [];
    const headline = headlineOf(situation);
    if (headline === null) return [];
    return [
      {
        situationNumber: situation.situationNumber,
        codespaceId: situation.codespace?.codespaceId ?? null,
        headline,
        createdAt: timestamp(situation.creationTime),
      },
    ];
  });
}

/** Newest first, without a creation time last, then by situation number. */
function newestFirst(a: TourCandidate, b: TourCandidate): number {
  const createdA = a.createdAt ?? -Infinity;
  const createdB = b.createdAt ?? -Infinity;
  if (createdA !== createdB) return createdA > createdB ? -1 : 1;
  return a.situationNumber < b.situationNumber ? -1 : 1;
}

/**
 * The situation to show next, or null when there is none.
 *
 * Neither random nor by severity: a few publishers have most of the feed and
 * repeat a handful of messages ("take the next train") on many situations,
 * and hardly any severity ranks above normal. So situations of one codespace
 * with one headline are a group, shown once a round, and codespaces take
 * turns. Only where a run starts is random (`random`, 0 to 1), so a screen
 * that restarts often does not always show the same codespace. This decides what the tour shows next and nothing else; the map
 * still draws every situation.
 */
export function pickNext(
  candidates: TourCandidate[],
  memory: TourMemory,
  now: number,
  random: number,
): TourPick | null {
  if (candidates.length === 0) return null;

  // Sorted first, so each group's first member is its newest, and the groups
  // themselves are in the order their codespace shows them.
  const groups = new Map<string, TourCandidate[]>();
  for (const candidate of [...candidates].sort(newestFirst)) {
    const key = JSON.stringify([candidate.codespaceId, candidate.headline]);
    const group = groups.get(key);
    if (group) group.push(candidate);
    else groups.set(key, [candidate]);
  }

  const stillShown = memory.shownGroups.filter((key) => groups.has(key));
  const shown = stillShown.length === groups.size ? [] : stillShown;
  const shownSet = new Set(shown);
  const left = [...groups].filter(([key]) => !shownSet.has(key));

  const codespaceOf = (group: TourCandidate[]) => group[0].codespaceId ?? "";
  const codespaces = [
    ...new Set(left.map(([, group]) => codespaceOf(group))),
  ].sort();
  const last = memory.lastCodespace;
  const codespace =
    last === null
      ? codespaces[Math.floor(random * codespaces.length)]
      : (codespaces.find((id) => id > last) ?? codespaces[0]);

  const [key, group] = left.find(([, g]) => codespaceOf(g) === codespace)!;
  // The member shown longest ago, so a repeated message points at a different
  // place each round. The first of equals is the newest.
  const shownAt = (c: TourCandidate) =>
    memory.lastShownAt[c.situationNumber] ?? -Infinity;
  const target = group.reduce((best, c) =>
    shownAt(c) < shownAt(best) ? c : best,
  );

  const present = new Set(candidates.map((c) => c.situationNumber));
  return {
    situationNumber: target.situationNumber,
    position: shown.length + 1,
    total: groups.size,
    memory: {
      shownGroups: [...shown, key],
      lastShownAt: {
        ...Object.fromEntries(
          Object.entries(memory.lastShownAt).filter(([id]) => present.has(id)),
        ),
        [target.situationNumber]: now,
      },
      lastCodespace: codespace,
    },
  };
}
