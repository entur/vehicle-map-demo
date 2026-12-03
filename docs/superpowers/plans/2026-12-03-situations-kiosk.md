# Situations Kiosk Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `?mode=situations&kiosk=<seconds>` tours the current situations on a wall screen: one at a time, framed on the map, with its text in a band.

**Architecture:** Every decision is pure TypeScript in `src/domain/`: which situations qualify and which is next (`kioskTourCandidates.ts`), the run's state machine (`kioskTour.ts`) and the band's words (`kioskTourText.ts`). `useTourKiosk` ticks the machine and performs its effects through callbacks from `MapView`, as `useFixedViewKiosk` does. The camera stays with `SituationLayers`' existing selection fit. The shared situations feed learns to drop retired situations and to reopen after a failure.

**Tech Stack:** React 19, TypeScript, MUI 9, react-map-gl/maplibre (MapLibre 6), graphql-ws, Vitest (node), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-situations-kiosk-design.md`

> **Changed after execution:** the user chose a plain random pick over Task 2's rounds and turns. `TourMemory`, `TourPick` and the position in the round are gone; the spec and the code are current, Tasks 2, 3 and 6 below are not.

## Global Constraints

- Local imports carry the explicit `.ts`/`.tsx` extension. ESM only.
- Type-check with `npx tsc -p tsconfig.app.json --noEmit`; the root `tsc --noEmit` checks nothing.
- `npm run lint -- --max-warnings 0` must pass. A `.tsx` may export only components (`react-refresh`).
- Vitest collects only `src/**/*.test.ts`. Logic worth testing lives in `.ts`.
- Work on branch `situations-kiosk`, created with `--no-track`. Never push to `master`.
- Stage by explicit path, never `git add -A`. No AI attribution in commit messages.
- No real codespace ids in code or test comments; tests use made-up ones (`AAA`, `BBB`).
- Before each commit: `npx prettier --write` on the changed files.
- Tour dwell default **30 s**, choices **15 s, 30 s, 1 min, 2 min**. Chase default stays 180 s; idle default stays 120 s.
- Feed settles **2 s** after its first frame. Camera flight **3 s**, `essential`. Band height **152 px** (the chase's stays 128).
- Prune every **5 min**; reopen **30 s** after a failure.
- `MapBottomPadding` stays the only writer of the bottom padding. `SituationLayers` stays the only thing that frames a situation. Features are never rebuilt for a selection.
- Copy, verbatim: "Connecting…", "No situations published in this environment", "No current situations to show", "Situations unavailable, retrying…", "Tour situations", "Time per situation", "All situations".

## Additions to the spec

- **A resume always passes through `waiting` for one tick.** The selection is cleared, then set again in a later commit. Otherwise a resume that picks the situation already selected changes nothing, and the camera stays where the visitor left it. The band shows "Finding a situation…" for that second, and while the feed settles.
- **The tour's fit also sets the pitch** to `cameraFor(dimension).pitch`. A visitor's tilt in 2D is otherwise never undone, and a fit that cuts off the 2D/3D ease would strand the pitch half way.

## Review Focus

1. **Resume with only one candidate, after the visitor moved the map:** the situation is framed again. Task 3, "resumes through waiting".
2. **A visitor goes to vehicles mode, which empties the feed:** the round continues where it was. Task 3, "keeps its memory while the feed refills".
3. **The situation on screen ends or is retired mid-dwell:** the tour moves on at the next tick. Task 3, "moves on when its target is gone".
4. **A situation whose stops have no name and whose lines have no code:** the band omits the line; it never shows "null" or "undefined". Task 4, "leaves out what has no name".
5. **The network is down for hours, or the mode is left during the retry wait:** it keeps retrying, and never reopens after being stopped. Task 5.

## File Structure

| File                                                                            | Responsibility                                    |
| ------------------------------------------------------------------------------- | ------------------------------------------------- |
| `src/domain/kioskSchedule.ts`, `kioskSettings.ts` (modify)                      | The tour kind, its link, its choices and summary  |
| `src/domain/kioskTourCandidates.ts` (create)                                    | Who qualifies, and who is next                    |
| `src/domain/kioskTour.ts` (create)                                              | State machine and its effects                     |
| `src/domain/kioskTourText.ts` (create)                                          | The band's words                                  |
| `src/utils/keepSubscribed.ts`, `src/domain/situationFeed.ts` (create)           | Reopening loop; pruning rule                      |
| `src/hooks/useSituationsSubscription.ts` (modify)                               | Uses both                                         |
| `src/components/KioskBand.tsx`, `KioskPill.tsx`, `src/hooks/useNow.ts` (create) | Moved out of `KioskOverlay.tsx` for both overlays |
| `src/components/KioskTourOverlay.tsx` (create)                                  | The tour's band and pill                          |
| `src/hooks/useTourKiosk.ts` (create)                                            | Runs the machine                                  |
| `SituationLayers.tsx`, `MapView.tsx`, `KioskPanel.tsx`, `appMode.ts` (modify)   | Wiring and the Kiosk tool                         |

---

### Task 1: The tour kind and its link

**Files:**

- Modify: `src/domain/kioskSchedule.ts:17-150`, `src/domain/kioskSettings.ts`
- Test: `src/domain/kioskSchedule.test.ts`, `src/domain/kioskSettings.test.ts`

**Interfaces:**

- Consumes: `parseAppMode`, `AppMode` from `src/domain/appMode.ts`.
- Produces:
  - `DEFAULT_TOUR_DWELL_MS = 30_000`
  - `type TourKioskSettings = { kind: "tour" } & KioskConfig`, added to the `KioskSettings` union
  - `KIOSK_TOUR_DWELL_CHOICES_MS = [15_000, 30_000, 60_000, 120_000]`
  - `KIOSK_KINDS_BY_MODE: Record<AppMode, KioskSettings["kind"][]>`
  - `kioskTourSummary(filter: Partial<Filter> | null | undefined): KioskSummaryRow[]`

- [ ] **Step 1: Create the branch and commit the spec and plan**

```bash
git switch --no-track -c situations-kiosk
git add docs/superpowers/specs/2026-12-03-situations-kiosk-design.md docs/superpowers/plans/2026-12-03-situations-kiosk.md
git commit -m "Add design and plan for a situations kiosk"
```

- [ ] **Step 2: Write the failing tests**

In `kioskSchedule.test.ts`, inside the existing `describe`s:

```ts
// parseKioskSettings
it("is a tour in situations mode, with its own default dwell", () => {
  expect(parseKioskSettings("?mode=situations&kiosk=45&kioskIdle=30")).toEqual({
    kind: "tour",
    dwellMs: 45_000,
    idleMs: 30_000,
  });
  for (const raw of ["", "0", "abc"]) {
    expect(parseKioskSettings(`?mode=situations&kiosk=${raw}`)).toEqual({
      kind: "tour",
      dwellMs: DEFAULT_TOUR_DWELL_MS,
      idleMs: IDLE_MS,
    });
  }
});

it("is a chase in vehicles mode and in a mode it does not know", () => {
  for (const mode of ["vehicles", "nonsense"]) {
    expect(parseKioskSettings(`?mode=${mode}&kiosk=60`)?.kind).toBe("chase");
  }
});

it("is a fixed view whatever the mode says", () => {
  expect(
    parseKioskSettings(`?mode=situations&kiosk=60&kioskView=${FIXED_PARAM}`)
      ?.kind,
  ).toBe("fixed");
});

// withKioskParams
it("writes the mode its kind runs in, whatever the visitor is in", () => {
  const tour = { kind: "tour", dwellMs: 30_000, idleMs: IDLE_MS } as const;
  expect(withKioskParams(BASE, tour)).toBe(
    "https://example.test/?mode=situations&codespaceId=ATB&kiosk=30",
  );
  const chase = { kind: "chase", dwellMs: 60_000, idleMs: IDLE_MS } as const;
  expect(withKioskParams("https://example.test/?mode=situations", chase)).toBe(
    "https://example.test/?mode=vehicles&kiosk=60",
  );
});

it("leaves the mode alone without a session", () => {
  expect(
    withKioskParams("https://example.test/?mode=situations&kiosk=30", null),
  ).toBe("https://example.test/?mode=situations");
});
```

In `kioskSettings.test.ts`:

```ts
it("offers a tour in situations mode only", () => {
  expect(KIOSK_KINDS_BY_MODE).toEqual({
    vehicles: ["chase", "fixed"],
    situations: ["tour"],
  });
  expect(KIOSK_TOUR_DWELL_CHOICES_MS).toContain(DEFAULT_TOUR_DWELL_MS);
});

it("summarises a tour by codespace alone", () => {
  expect(kioskTourSummary(null)).toEqual([
    { label: "Situations", value: "All situations" },
  ]);
  expect(
    kioskTourSummary({ codespaceId: "AAA", operatorRef: "AAA:Operator:1" }),
  ).toEqual([{ label: "Codespace", value: "AAA" }]);
});
```

- [ ] **Step 3: Run them and see them fail**

Run: `npx vitest run src/domain/kioskSchedule.test.ts src/domain/kioskSettings.test.ts`
Expected: FAIL on the missing exports.

- [ ] **Step 4: Implement**

- `parseKioskSettings` chooses the kind from `parseAppMode(params.get("mode"))` once `kioskView` is ruled out. Give `parseKioskParam` a second parameter `defaultMs = DEFAULT_DWELL_MS`.
- `withKioskParams`: `kiosk` is written for `chase` and `tour`. `mode` joins the keys only when `settings` is non-null, since a null value in `wanted` deletes the key.
- `KIOSK_KIND_LABELS` gains `tour: "Tour situations"`.
- Update the doc comments on `KioskSettings`, `parseKioskSettings` and `withKioskParams`, which say no other key is touched.
- The union's new member breaks type narrowing in `KioskPanel.tsx` (`sessionRows`) and `MapView.tsx` (`onStart`). Make both `switch` on `kind`. In `sessionRows` the tour case returns "Time per situation" and "Resume after a touch"; in `onStart` it does nothing until Task 7.

- [ ] **Step 5: Run the tests, the type check and lint**

Run: `npx vitest run src/domain && npx tsc -p tsconfig.app.json --noEmit && npm run lint -- --max-warnings 0`
Expected: all pass, including every existing kiosk test unchanged.

- [ ] **Step 6: Commit** — `git commit -m "Read a kiosk link in situations mode as a tour"` with the six files staged by path.

---

### Task 2: Who qualifies, and who is next

**Files:**

- Create: `src/domain/kioskTourCandidates.ts`
- Test: `src/domain/kioskTourCandidates.test.ts`

**Interfaces:**

- Consumes: `NationalSituation`, `ValidityPeriod`; `matchesCodespace`; `pickTranslation`; `makeSituation` in tests.
- Produces:
  - `type TourCandidate = { situationNumber: string; codespaceId: string | null; headline: string; createdAt: number | null }`
  - `headlineOf(situation: NationalSituation): string | null`
  - `activePeriodAt(situation: NationalSituation, now: number): ValidityPeriod | "always" | null` — `"always"` with no periods, null when none contains `now`. Of several, the one with the latest start.
  - `tourCandidates(mapped: NationalSituation[], codespaceId: string | null, now: number): TourCandidate[]`
  - `type TourMemory = { shownGroups: string[]; lastShownAt: Record<string, number>; lastCodespace: string | null }`, `EMPTY_TOUR_MEMORY`
  - `type TourPick = { situationNumber: string; position: number; total: number; memory: TourMemory }`
  - `pickNext(candidates: TourCandidate[], memory: TourMemory, now: number): TourPick | null`

- [ ] **Step 1: Write the failing tests**

```ts
const NOW = Date.parse("2026-08-15T12:00:00Z"); // inside makeSituation's period

describe("tourCandidates", () => {
  const numbers = (overrides: Partial<NationalSituation>, codespace = null) =>
    tourCandidates([makeSituation(overrides)], codespace, NOW).length;

  it("takes active situations only", () => {
    const period = (startTime: string | null, endTime: string | null) => ({
      validityPeriods: [{ startTime, endTime }],
    });
    expect(numbers({})).toBe(1);
    expect(numbers({ validityPeriods: [] })).toBe(1);
    expect(numbers(period(null, null))).toBe(1);
    expect(numbers(period("2026-08-01T00:00:00Z", null))).toBe(1);
    expect(numbers(period(null, "2026-08-15T11:59:59Z"))).toBe(0);
    expect(numbers(period("2026-08-15T12:00:01Z", null))).toBe(0);
  });

  it("keeps to the codespace", () => {
    const own = [makeSituation()]; // codespace TST
    expect(tourCandidates(own, "TST", NOW)).toHaveLength(1);
    expect(tourCandidates(own, "AAA", NOW)).toHaveLength(0);
  });

  it("takes its headline from the summary, else the description, else drops it", () => {
    const text = [{ value: "Only this", language: null }];
    const [fromDescription] = tourCandidates(
      [makeSituation({ summary: [], description: text })],
      null,
      NOW,
    );
    expect(fromDescription.headline).toBe("Only this");
    expect(numbers({ summary: [], description: [] })).toBe(0);
  });
});

describe("pickNext", () => {
  const c = (
    situationNumber: string,
    codespaceId: string | null,
    headline: string,
    createdAt: number | null = 0,
  ): TourCandidate => ({ situationNumber, codespaceId, headline, createdAt });

  /** Situation numbers of `count` picks in a row. */
  function tour(candidates: TourCandidate[], count: number) {
    let memory = EMPTY_TOUR_MEMORY;
    return Array.from({ length: count }, (_, i) => {
      const pick = pickNext(candidates, memory, i)!;
      memory = pick.memory;
      return pick.situationNumber;
    });
  }

  it("is null with nothing to show", () => {
    expect(pickNext([], EMPTY_TOUR_MEMORY, NOW)).toBeNull();
  });

  it("takes turns between codespaces, then finishes the larger one", () => {
    expect(
      tour(
        [
          c("a1", "AAA", "x", 3),
          c("a2", "AAA", "y", 2),
          c("a3", "AAA", "z", 1),
          c("b1", "BBB", "x"),
        ],
        4,
      ),
    ).toEqual(["a1", "b1", "a2", "a3"]);
  });

  it("shows a repeated message once a round, at a new place each round", () => {
    const same = [c("a1", "AAA", "x", 2), c("a2", "AAA", "x", 1)];
    expect(tour([...same, c("a3", "AAA", "y", 0)], 4)).toEqual([
      "a1",
      "a3",
      "a2",
      "a3",
    ]);
  });

  it("puts a missing creation time last and breaks ties on the number", () => {
    expect(
      tour(
        [
          c("a3", "AAA", "x", null),
          c("a2", "AAA", "y", 5),
          c("a1", "AAA", "z", 5),
        ],
        3,
      ),
    ).toEqual(["a1", "a2", "a3"]);
  });

  it("shows a new arrival at its codespace's next turn, in the same round", () => {
    const old = [c("a1", "AAA", "x", 2), c("a2", "AAA", "y", 1)];
    const first = pickNext(old, EMPTY_TOUR_MEMORY, 0)!;
    const second = pickNext([...old, c("a9", "AAA", "z", 9)], first.memory, 1)!;
    expect(second).toMatchObject({
      situationNumber: "a9",
      position: 2,
      total: 3,
    });
  });

  it("starts a new round at position 1 and forgets what is gone", () => {
    const first = pickNext([c("a1", "AAA", "x")], EMPTY_TOUR_MEMORY, 0)!;
    const next = pickNext([c("b1", "BBB", "y")], first.memory, 1)!;
    expect(next).toMatchObject({ position: 1, total: 1 });
    expect(Object.keys(next.memory.lastShownAt)).toEqual(["b1"]);
  });

  it("treats no codespace as one codespace", () => {
    expect(
      tour(
        [c("n1", null, "x", 2), c("n2", null, "y", 1), c("a1", "AAA", "x")],
        3,
      ),
    ).toEqual(["n1", "a1", "n2"]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/domain/kioskTourCandidates.test.ts`. Expected: FAIL, module missing.

- [ ] **Step 3: Implement**

`pickNext` in order: build groups keyed `JSON.stringify([codespaceId, headline])`; drop from memory the groups and numbers no longer present; if no group is unshown, empty `shownGroups`; among codespaces with an unshown group, sorted with `<` and null as `""`, take the first after `lastCodespace` cyclically (the first one when memory is empty); within it the group whose newest member is newest; within that the member with the lowest `lastShownAt` (never shown is lowest), then the newest, then the lowest number. `position` is the number of current groups shown including this one. An unparsable `creationTime` is null.

Memory's initial `lastCodespace` is null and null also means "no codespace"; both sort as `""`, and with empty `lastShownAt` the first pick starts from the beginning.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "Choose which situation a kiosk tour shows next"`

---

### Task 3: The state machine

**Files:**

- Create: `src/domain/kioskTour.ts`
- Test: `src/domain/kioskTour.test.ts`

**Interfaces:**

- Consumes: Task 2; `KioskConfig`, `INPUT_COALESCE_MS` from `kioskSchedule.ts`.
- Produces:
  - `FEED_SETTLE_MS = 2_000`, `TOUR_FLIGHT_MS = 3_000`
  - `isFeedSettled(openedAt: number | null, now: number): boolean`
  - `type TourPhase = { kind: "waiting"; reason: "starting" | "noMatch" } | { kind: "touring"; situationNumber: string; since: number; position: number; total: number } | { kind: "paused"; lastInputAt: number }`
  - `type TourState = { phase: TourPhase; memory: TourMemory }`, `INITIAL_TOUR_STATE` (waiting, starting)
  - `type TourEvent = { type: "tick"; now: number; settled: boolean; candidates: TourCandidate[] } | { type: "input"; now: number } | { type: "resume"; now: number }`
  - `tourStep(state: TourState, event: TourEvent, config: KioskConfig): TourState` — returns `state` itself when nothing changes
  - `type TourEffect = "restoreSetup" | "select" | "clearSelection" | "holdCamera"`
  - `tourEffectsOf(prev: TourPhase, next: TourPhase): TourEffect[]`

- [ ] **Step 1: Write the failing tests**

```ts
const CONFIG = { dwellMs: 30_000, idleMs: 120_000 };
const A = {
  situationNumber: "a1",
  codespaceId: "AAA",
  headline: "x",
  createdAt: 2,
};
const B = {
  situationNumber: "b1",
  codespaceId: "BBB",
  headline: "y",
  createdAt: 1,
};
const tick = (now: number, candidates = [A, B], settled = true): TourEvent => ({
  type: "tick",
  now,
  settled,
  candidates,
});
const run = (events: TourEvent[], from = INITIAL_TOUR_STATE) =>
  events.reduce((state, event) => tourStep(state, event, CONFIG), from);

it("settles 2 s after the first frame", () => {
  expect(isFeedSettled(null, 5_000)).toBe(false);
  expect(isFeedSettled(1_000, 2_999)).toBe(false);
  expect(isFeedSettled(1_000, 3_000)).toBe(true);
});

it("waits for a settled feed, then picks", () => {
  expect(run([tick(0, [A], false)])).toBe(INITIAL_TOUR_STATE);
  expect(run([tick(0)]).phase).toEqual({
    kind: "touring",
    situationNumber: "a1",
    since: 0,
    position: 1,
    total: 2,
  });
  expect(run([tick(0, [])]).phase).toEqual({
    kind: "waiting",
    reason: "noMatch",
  });
});

it("moves on after the dwell", () => {
  const first = run([tick(0)]);
  expect(run([tick(29_999)], first)).toBe(first);
  expect(run([tick(30_000)], first).phase).toMatchObject({
    situationNumber: "b1",
    since: 30_000,
  });
});

it("moves on when its target is gone", () => {
  expect(run([tick(0), tick(1_000, [B])]).phase).toMatchObject({
    situationNumber: "b1",
  });
  expect(run([tick(0), tick(1_000, [])]).phase).toEqual({
    kind: "waiting",
    reason: "noMatch",
  });
});

it("restarts the dwell of a single candidate", () => {
  expect(run([tick(0, [A]), tick(30_000, [A])]).phase).toMatchObject({
    situationNumber: "a1",
    since: 30_000,
  });
});

it("pauses on input, coalescing less than a second apart", () => {
  const paused = run([tick(0), { type: "input", now: 5_000 }]);
  expect(paused.phase).toEqual({ kind: "paused", lastInputAt: 5_000 });
  expect(run([{ type: "input", now: 5_999 }], paused)).toBe(paused);
  expect(run([tick(124_999)], paused)).toBe(paused);
});

it("resumes through waiting, after the idle time or at once", () => {
  const paused = run([tick(0, [A]), { type: "input", now: 5_000 }]);
  const starting = { kind: "waiting", reason: "starting" };
  expect(run([tick(125_000, [A])], paused).phase).toEqual(starting);
  const resumed = run([{ type: "resume", now: 6_000 }], paused);
  expect(resumed.phase).toEqual(starting);
  expect(run([tick(7_000, [A])], resumed).phase).toMatchObject({
    situationNumber: "a1",
  });
});

it("ignores resume when not paused", () => {
  const first = run([tick(0)]);
  expect(run([{ type: "resume", now: 1 }], first)).toBe(first);
});

it("keeps its memory while the feed refills", () => {
  const resumed = run([
    tick(0),
    { type: "input", now: 1_000 },
    { type: "resume", now: 2_000 },
    tick(3_000, [], false),
    tick(4_000, [A], false),
    tick(5_000),
  ]);
  expect(resumed.phase).toMatchObject({ situationNumber: "b1", position: 2 });
});

describe("tourEffectsOf", () => {
  const touring = (situationNumber: string, since = 0): TourPhase => ({
    kind: "touring",
    situationNumber,
    since,
    position: 1,
    total: 2,
  });
  const waiting: TourPhase = { kind: "waiting", reason: "starting" };
  const pausedAt = (lastInputAt: number): TourPhase => ({
    kind: "paused",
    lastInputAt,
  });

  it("selects each new situation", () => {
    expect(tourEffectsOf(waiting, touring("a1"))).toEqual(["select"]);
    expect(tourEffectsOf(touring("a1"), touring("b1"))).toEqual(["select"]);
    expect(tourEffectsOf(touring("a1"), touring("a1", 30_000))).toEqual([]);
  });
  it("clears the selection when nothing is left", () => {
    expect(tourEffectsOf(touring("a1"), waiting)).toEqual(["clearSelection"]);
  });
  it("holds the camera only when paused in flight", () => {
    expect(tourEffectsOf(touring("a1"), pausedAt(2_999))).toEqual([
      "holdCamera",
    ]);
    expect(tourEffectsOf(touring("a1"), pausedAt(3_000))).toEqual([]);
  });
  it("clears the visitor's selection, then restores, on resume", () => {
    expect(tourEffectsOf(pausedAt(0), waiting)).toEqual([
      "clearSelection",
      "restoreSetup",
    ]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/domain/kioskTour.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** to the signatures above. `pickNext` is called only on a settled tick; a tick in `waiting` with an unchanged reason returns `state`. An unsettled tick while `touring` goes to `waiting`/`starting` with the memory kept.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add the kiosk tour's state machine"`

---

### Task 4: The band's words

**Files:**

- Create: `src/domain/kioskTourText.ts`
- Test: `src/domain/kioskTourText.test.ts`

**Interfaces:**

- Consumes: `headlineOf`, `activePeriodAt` (Task 2); `TourPhase` (Task 3); `pickTranslation`, `isRedundant`; `SituationsStatus`.
- Produces:
  - `appliesTo(affects: Affects | null): string | null`
  - `type TourText = { appliesTo: string | null; headline: string; body: string | null; sinceMs: number | null; severity: "Severe" | "Very severe" | null; codespaceId: string | null }`
  - `tourText(situation: NationalSituation, now: number): TourText`
  - `tourWaitingText(reason: "starting" | "noMatch", status: SituationsStatus, held: number): string`

- [ ] **Step 1: Write the failing tests**

Build affects with a local helper `affects(lines: (string | null)[], stops: (string | null)[]): Affects` that makes one `affectedLines` entry per line (`publicCode`, `lineName: ""`) and puts the stops in `stopPoints`.

```ts
describe("appliesTo", () => {
  it("names lines, then stops", () => {
    expect(appliesTo(affects(["81"], ["Bjørvika"]))).toBe("Line 81 · Bjørvika");
    expect(appliesTo(affects(["1", "2"], []))).toBe("Lines 1, 2");
  });
  it("caps at three lines and two stops, counting the rest", () => {
    expect(appliesTo(affects(["1", "2", "3", "4", "5"], ["A", "B", "C"]))).toBe(
      "Lines 1, 2, 3 +2 · A, B +1",
    );
  });
  it("names each once, whichever source it came from", () => {
    const both = affects(["1", "1"], ["A", "A"]);
    both.vehicleJourneys = [
      {
        serviceJourney: null,
        datedServiceJourney: null,
        line: { lineRef: "AAA:Line:1", lineName: "", publicCode: "1" },
        operator: null,
        stops: [
          { stop: { id: "q", name: "A", location: null }, stopConditions: [] },
        ],
        affectedPointsOnLink: null,
      },
    ];
    expect(appliesTo(both)).toBe("Line 1 · A");
  });
  it("leaves out what has no name", () => {
    expect(appliesTo(affects([null], [null]))).toBeNull();
    expect(appliesTo(null)).toBeNull();
  });
});

describe("tourText", () => {
  const t = (value: string) => [{ value, language: "NO" }];
  it("adds the description, else the advice, when it says something new", () => {
    const body = (description: string, advice: string) =>
      tourText(
        makeSituation({
          summary: t("Head"),
          description: t(description),
          advice: t(advice),
        }),
        NOW,
      ).body;
    expect(body("More", "Advice")).toBe("More");
    expect(body("Head", "Advice")).toBe("Advice");
    expect(body("Head", "Head")).toBeNull();
  });
  it("dates it from the active period", () => {
    expect(tourText(makeSituation(), NOW).sinceMs).toBe(
      Date.parse("2026-08-01T00:00:00Z"),
    );
    expect(
      tourText(makeSituation({ validityPeriods: [] }), NOW).sinceMs,
    ).toBeNull();
  });
  it("names only the severities above normal", () => {
    const severity = (value: SeverityEnumeration | null) =>
      tourText(makeSituation({ severity: value }), NOW).severity;
    expect(severity("verySevere")).toBe("Very severe");
    expect(severity("severe")).toBe("Severe");
    for (const value of ["normal", "undefined", "noImpact", null] as const) {
      expect(severity(value)).toBeNull();
    }
  });
});

it("says why it waits", () => {
  expect(tourWaitingText("starting", "connecting", 0)).toBe("Connecting…");
  expect(tourWaitingText("starting", "empty", 0)).toBe(
    "No situations published in this environment",
  );
  expect(tourWaitingText("starting", "error", 0)).toBe(
    "Situations unavailable, retrying…",
  );
  expect(tourWaitingText("starting", "live", 20)).toBe("Finding a situation…");
  expect(tourWaitingText("noMatch", "live", 20)).toBe(
    "No current situations to show",
  );
  expect(tourWaitingText("noMatch", "error", 20)).toBe(
    "No current situations to show",
  );
});
```

- [ ] **Step 2: Run** `npx vitest run src/domain/kioskTourText.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement.** A line is named by `publicCode`, else `lineName`; blank strings count as missing. Order is the feed's: `affectedLines` before `vehicleJourneys`; stops from `stopPoints`, `stopPlaces`, journeys, lines.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Word a situation for the kiosk band"`

---

### Task 5: A feed that stays right for days

**Files:**

- Create: `src/utils/keepSubscribed.ts`, `src/domain/situationFeed.ts`
- Modify: `src/hooks/useSituationsSubscription.ts`
- Test: `src/utils/keepSubscribed.test.ts`, `src/domain/situationFeed.test.ts`

**Interfaces:**

- Produces:
  - `keepSubscribed<T>(options: { open: () => AsyncIterableIterator<T>; onEvent: (event: T) => void; onDown: (error: unknown) => void; retryMs: number }): () => void` — returns `stop`. `onDown` gets `null` when the stream completed.
  - `retiredSituations(arrivedAt: ReadonlyMap<string, number>, served: readonly string[], requestedAt: number): string[]`
  - `SituationsFeed` gains `openedAt: number | null`: epoch ms of the first frame since the feed was enabled; unchanged by a reopening, null again once disabled.

- [ ] **Step 1: Write the failing tests**

`situationFeed.test.ts`:

```ts
it("retires what the server no longer serves", () => {
  const arrivedAt = new Map([
    ["kept", 1],
    ["gone", 1],
    ["new", 10],
  ]);
  expect(retiredSituations(arrivedAt, ["kept"], 10)).toEqual(["gone"]);
});
it("retires nothing on an empty answer", () => {
  expect(retiredSituations(new Map([["a", 1]]), [], 10)).toEqual([]);
});
```

`keepSubscribed.test.ts`, with `vi.useFakeTimers()` and async generators as streams. A generator can yield, return, throw, or hang on `new Promise(() => {})`:

```ts
it("passes events on, then reopens after a failure and after a completion", async () => {
  const failure = new Error("down");
  const streams = [
    async function* () {
      yield 1;
      throw failure;
    },
    async function* () {
      yield 2;
    },
    async function* () {
      yield 3;
      await new Promise(() => {});
    },
  ];
  const open = vi.fn(() => streams[open.mock.calls.length - 1]());
  const events: number[] = [];
  const downs: unknown[] = [];
  keepSubscribed<number>({
    open,
    onEvent: (event) => events.push(event),
    onDown: (error) => downs.push(error),
    retryMs: 30_000,
  });
  await vi.advanceTimersByTimeAsync(29_999);
  expect(open).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(open).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(events).toEqual([1, 2, 3]);
  expect(downs).toEqual([failure, null]);
});

it("keeps retrying for as long as it fails", async () => {
  const open = vi.fn(async function* (): AsyncGenerator<number> {
    throw new Error("down");
  });
  keepSubscribed({ open, onEvent: vi.fn(), onDown: vi.fn(), retryMs: 30_000 });
  await vi.advanceTimersByTimeAsync(30_000 * 100);
  expect(open).toHaveBeenCalledTimes(101);
});

it("never reopens once stopped during the wait", async () => {
  const open = vi.fn(async function* (): AsyncGenerator<number> {});
  const onDown = vi.fn();
  const stop = keepSubscribed({
    open,
    onEvent: vi.fn(),
    onDown,
    retryMs: 30_000,
  });
  await vi.advanceTimersByTimeAsync(1_000);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(open).toHaveBeenCalledTimes(1);
  expect(onDown).toHaveBeenCalledTimes(1);
});
```

Add a fourth, "returns the iterator and drops late events when stopped": a hand-written iterator whose `next` promise the test resolves after `stop()`. Expect `return` called once, and neither `onEvent` nor `onDown` called.

- [ ] **Step 2: Run** `npx vitest run src/utils/keepSubscribed.test.ts src/domain/situationFeed.test.ts`. Expected: FAIL, modules missing.

- [ ] **Step 3: Implement both, then use them in the hook**

In `useSituationsSubscription`:

- Replace the `for await` block and its `cancelled` flag with `keepSubscribed`, `retryMs` 30_000. `onDown` logs a non-null error with the existing message and sets the status to `error`, keeping `situations`.
- Keep a second ref map, `arrivedAt`, set for every incoming situation and emptied with `byNumber`.
- Every 5 minutes while enabled, query `{ situations { situationNumber } }` with `graphqlRequest`, `useRequestHeaders` and an `AbortController`, modelled on `useKioskCandidates`. Note `requestedAt` before the request. Delete what `retiredSituations` returns from both maps and publish the feed only when something was deleted, leaving `status`, `lastUpdated` and `openedAt` alone. `console.warn` on a failure that is not an abort, and on an empty answer while situations are held.
- Put the poll in its own effect, so that nothing it depends on can reopen the subscription. `useRequestHeaders` is already stable.
- Update the doc comment: it says there is no removal and that the set is under 600.

- [ ] **Step 4: Run** `npm test && npx tsc -p tsconfig.app.json --noEmit && npm run lint -- --max-warnings 0`. Expected: all pass.

- [ ] **Step 5: Check it live.** With `npm run dev`, open `/?mode=situations` in a headless Playwright script: the panel fills. Then `context.setOffline(true)` for two minutes and back: the list stays, and the status returns to live within about a minute of reconnecting.

- [ ] **Step 6: Commit** — `git commit -m "Drop retired situations and reopen the feed after a failure"`

---

### Task 6: The band

**Files:**

- Create: `src/components/KioskBand.tsx`, `src/components/KioskPill.tsx`, `src/hooks/useNow.ts`, `src/components/KioskTourOverlay.tsx`
- Modify: `src/components/KioskOverlay.tsx`

**Interfaces:**

- Consumes: Tasks 3 and 4.
- Produces:
  - `KioskBand` with a new required prop `height: number`, otherwise as today
  - `KioskPill`, `KioskPausedPill`, both from `KioskPill.tsx`; `useNow(intervalMs: number): number`
  - `KioskTourOverlay({ phase, config, situation, status, held, narrow, bottom, onCoveredChange, onResume }: { phase: TourPhase; config: KioskConfig; situation: NationalSituation | null; status: SituationsStatus; held: number; narrow: boolean; bottom: number; onCoveredChange: (px: number) => void; onResume: () => void })`

- [ ] **Step 1: Move** `KioskBand`, `KioskPill`, `KioskPausedPill` and `useNow` out of `KioskOverlay.tsx` with their comments, changing nothing but the `height` prop. `KioskOverlay` passes its `BAND_HEIGHT` (128).

- [ ] **Step 2: Write `KioskTourOverlay`**

- Paused: `KioskPausedPill`, with `resumesInMs` from `lastInputAt` and `config.idleMs`.
- Narrow: a `KioskPill` with the waiting text while waiting, otherwise nothing.
- Wide: one `KioskBand` of height 152 for both `waiting` and `touring`, so that it never remounts. `progress` is the share of the dwell passed, null while waiting.
- Touring layout, two columns. Left, flexible and `minWidth: 0`: `appliesTo` (h6, `text.secondary`, `noWrap`), headline (h4, weight 700, `noWrap`), body (h6, clamped to two lines with `-webkit-line-clamp`). Right, fixed, right-aligned, `text.secondary`: severity when there is one, in `SEVERITY_SEVERE`; `since 28 Aug, 13:18` (`toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })`); then `codespace · 12/225` with tabular figures, without the codespace when it is null.
- `situation` null while touring (gone from the feed, less than a second before the next tick) draws an empty band.

If h4 plus two h6 body lines plus the first line do not fit 152 px less padding, reduce the type, not the line counts; the height is fixed by the spec.

- [ ] **Step 3: Run** `npx tsc -p tsconfig.app.json --noEmit && npm run lint -- --max-warnings 0 && npx playwright test tests/kiosk.spec.ts`. Expected: pass. The chase's overlay must be unchanged by the move.

- [ ] **Step 4: Commit** — `git commit -m "Add the kiosk tour's band"`

---

### Task 7: Running the tour

**Files:**

- Create: `src/hooks/useTourKiosk.ts`
- Modify: `src/components/SituationLayers.tsx`, `src/components/MapView.tsx`
- Test: `tests/kiosk.spec.ts`

**Interfaces:**

- Consumes: all earlier tasks; `KioskSetup`, `readSetup`, `devIdleOverride` from `useKiosk.ts`; `useKioskInput`.
- Produces:
  - `type TourSetup = KioskSetup & { dimension: ViewDimension }`
  - `type TourActions = { select: (situationNumber: string | null) => void; restore: (setup: TourSetup) => void }`
  - `useTourKiosk({ session, beginSession, endSession, mapRef, mapped, openedAt, actions, currentSetup }): { phase: TourPhase | null; config: KioskConfig; setupFilter: Partial<Filter>; resume: () => void; start: (dwellMs: number, idleMs: number) => void; stop: () => void }`, where `mapped: NationalSituation[]` and `openedAt: number | null`
  - `SituationLayers` prop `tour: { pitch: number } | null`

- [ ] **Step 1: Replace the first Playwright test and add two**

Replace "hides the app's controls and switches to vehicles" with:

```ts
test("tours situations from a link in situations mode", async ({ page }) => {
  await page.goto("/?mode=situations&kiosk=20");
  const vehicles = page.getByRole("button", { name: "Vehicles", exact: true });
  await expect(page.getByRole("region", { name: "Kiosk" })).toBeVisible();
  await expect(vehicles).toHaveCount(0);
  await expect(page).toHaveURL(/mode=situations/);
  await expect(page).toHaveURL(/kiosk=20/);
});

test("a fixed view runs in vehicles mode whatever the link says", async ({
  page,
}) => {
  await page.goto("/?mode=situations&kioskView=59.911,10.755,15,0,0");
  await expect(page).toHaveURL(/mode=vehicles/, { timeout: 30000 });
});

test("a tour pauses on input and undoes the visitor's mode switch", async ({
  page,
}) => {
  await page.goto("/?mode=situations&kiosk=20");
  const touring = () =>
    page.waitForFunction(
      () => (window as unknown as KioskWindow).__kiosk?.phase === "touring",
      null,
      { timeout: 30000 },
    );
  const found = await touring().then(
    () => true,
    () => false,
  );
  test.skip(!found, "No situation to tour on dev");

  await page.keyboard.press("Shift");
  await expect(page.getByText(/Kiosk paused/)).toBeVisible();
  // The ordinary detail card, for what was on screen.
  await expect(
    page.getByRole("region", { name: "Selected situation" }),
  ).toBeVisible();
  const vehicles = page.getByRole("button", { name: "Vehicles", exact: true });
  await vehicles.click({ force: true });
  await expect(page).toHaveURL(/mode=vehicles/);

  await expect(page).toHaveURL(/mode=situations/, { timeout: 20000 });
  await expect(vehicles).toHaveCount(0);
  await touring();
});
```

Run: `npx playwright test tests/kiosk.spec.ts -g "tour"`. Expected: FAIL; there is no Kiosk region.

- [ ] **Step 2: Write `useTourKiosk`** on the pattern of `useFixedViewKiosk`: a new session id resets the state and re-reads the setup during render, `liveRun` drops a stopped run's callbacks, and effects are performed where the transition happens, through a `latest` ref.

- `readSetup` gives the filter; `dimension` is `parseViewDimension` of the URL's `view`, because on a cold load the app's own state is still 2D at the first render.
- The 1 s tick computes `tourCandidates(mapped, setup.filter.codespaceId ?? null, now)` and `isFeedSettled(openedAt, now)`.
- `select` → `actions.select(number)`; `clearSelection` → `actions.select(null)`; `holdCamera` → `map.stop()`; `restoreSetup` → `actions.restore(setup)`.
- The start of a run clears the selection and restores once from an effect, as in the fixed view. `stop` cuts off the run, clears the selection, and calls `restore`, so that a stop from a paused run in vehicles mode ends in situations mode.
- `window.__kiosk = { phase: phase.kind }` in development, written only while a run exists.

- [ ] **Step 3: Change `SituationLayers`**

- The selection fit spreads `{ duration: TOUR_FLIGHT_MS, essential: true, pitch: tour.pitch }` over `FIT_OPTIONS` while `tour` is set. Read it from the closure and not as a dependency: pausing must not re-fit.
- While `tour` is set, a held `popup` is set to null during render, as `SituationsProvider` does with its selection.

- [ ] **Step 4: Wire `MapView`**

- `tourSession` beside `chaseSession`; `mapped` memoised from `partitionByMappability(filtered, features)`.
- `restore`: `switchMode("situations")`, `restoredFilter`, the setup's `mapViewOptions` with `showAffectedStops` and `showAffectedLines` true, the transit network, `setFilter(EMPTY_SITUATION_FILTER)`, `setSheetSnap("peek")`, and `setViewDimension(setup.dimension)` **after** `switchMode`, which can itself return the map to 2D.
- `kioskRunning` includes a tour that is not paused. Rename `chaseKioskRunning` to `bandKioskRunning`; it already reads "running and not a fixed view", so `kioskBand` follows.
- `SituationDetailPanel` renders only when `!kioskBand`.
- `SituationLayers` gets `tour={tourRunning ? { pitch: cameraFor(viewDimension).pitch } : null}`.
- `kioskTool`: the tour's `setupFilter`, `onStart` for `tour`, and its `stop` in `onStop`.
- Render `KioskTourOverlay` when `phase` is not null. `situation` is looked up in `feed.situations`, `held` is its length.

- [ ] **Step 5: Run** `npx playwright test tests/kiosk.spec.ts && npm test && npx tsc -p tsconfig.app.json --noEmit && npm run lint -- --max-warnings 0`. Expected: pass; only tests that need dev content may skip.

- [ ] **Step 6: Look at it.** Headless Playwright with swiftshader, screenshots of a touring band at 1920×1080 and 390×844, light and dark, and one in `view=3d`. Check that nothing overflows the band, the situation sits in the map above it, and the attribution is clear. Also run `&codespaceId=<a codespace with one situation>`, pause, pan away, resume: the situation is framed again.

- [ ] **Step 7: Commit** — `git commit -m "Run a situations tour from a kiosk link"`

---

### Task 8: The Kiosk tool and the docs

**Files:**

- Modify: `src/domain/appMode.ts:170-175`, `src/components/KioskPanel.tsx`, `src/components/RightMenu/types.ts`, `src/components/MapView.tsx`, `.claude/rules/kiosk.md`, `CLAUDE.md`
- Test: `src/domain/appMode.test.ts`, `tests/kiosk.spec.ts`

**Interfaces:**

- Consumes: `KIOSK_KINDS_BY_MODE`, `KIOSK_TOUR_DWELL_CHOICES_MS`, `kioskTourSummary` (Task 1).
- Produces: `KioskTool` gains `mode: AppMode`.

- [ ] **Step 1: Write the failing tests**

In `appMode.test.ts`, the situations list becomes `["layers", "filtering", "situations", "situationStats", "kiosk"]`, and the vehicles-only kiosk test becomes:

```ts
it("offers the kiosk in both modes, in the default width", () => {
  for (const mode of APP_MODES) {
    expect(rightRailTools(mode)).toContain("kiosk");
  }
  expect(isWideTool("kiosk")).toBe(false);
});
```

In `tests/kiosk.spec.ts`:

```ts
test("starts and stops a tour from the Kiosk tool", async ({ page }) => {
  await page.goto("/?mode=situations");
  const kiosk = page.getByRole("button", { name: "Kiosk", exact: true });
  await kiosk.click();
  const panel = page.getByRole("region", { name: "Kiosk" });
  await expect(panel.getByText("All situations")).toBeVisible();
  await expect(panel.getByLabel("Kind")).toHaveCount(0);

  await panel.getByRole("button", { name: "Start" }).click();
  await expect(page).toHaveURL(/[?&]kiosk=30(&|$)/);
  await expect(page).toHaveURL(/mode=situations/);
  await expect(kiosk).toHaveCount(0);

  await page.keyboard.press("Shift");
  await kiosk.click();
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(page).not.toHaveURL(/kiosk=/);
  await expect(page).toHaveURL(/mode=situations/);
});
```

Run: `npx vitest run src/domain/appMode.test.ts`. Expected: FAIL.

- [ ] **Step 2: Implement**

- Add `kiosk` last in the situations tools.
- `KioskPanel` takes `mode`. The kind in force is the chosen one when `KIOSK_KINDS_BY_MODE[mode]` has it, else that list's first, so switching mode with the panel open is safe. The Kind select lists only the mode's kinds and is not rendered when there is one.
- The tour has its own dwell state, default `DEFAULT_TOUR_DWELL_MS`, and the select "Time per situation".
- Intro text for a tour: "Shows one situation after another, for a wall screen. A touch pauses it."
- The heading over the summary is "Shows" for a tour, and the summary is `kioskTourSummary`.
- `MapView` adds `mode` to `kioskTool` and its dependencies.

- [ ] **Step 3: Update the docs**

- `.claude/rules/kiosk.md`: a "Tour" bullet group covering what the mode in the link decides, the pick rule and why (repeated messages, two dominant publishers), that every resume passes through `waiting`, that the fit carries the pitch, and that the memory survives a feed refill. Correct the statements that `?mode=situations&kiosk` forces vehicles mode, that the tool is vehicles-only, and that `withKioskParams` touches no other key.
- `CLAUDE.md`, data flow item 5: "no TTL" stays true, but the feed is pruned against the server's list every 5 minutes and reopened 30 s after a failure. Under the camera-effects invariant, add that the selection fit takes the tour's duration and pitch.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run build && npm run lint -- --max-warnings 0 && npx prettier . --check && npx playwright test`
Expected: all pass. This is the full Playwright suite, once, before a PR.

- [ ] **Step 5: Commit** — `git commit -m "Offer the situations tour in the Kiosk tool"`
