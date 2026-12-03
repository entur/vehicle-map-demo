# Situations kiosk — design

Date: 2026-12-03

Items marked **(call)** were filled in by the author rather than decided by the user.

## Purpose

Let a wall screen run situations mode unattended, for **people passing by** who want to
see what is disrupted now. The screen tours the situations: it selects one, frames it on
the map, shows its text in a large band, and moves on.

Goals: readable from a distance; varied; right after days of running; started by one link.

Non-goals: a data-quality screen (flags, `situationNumber`, version), showing affected
vehicles (only one feed runs at a time), a fixed view or an overview board for situations,
severity/report-type facets in the link, a phone-specific layout.

It has failed if it repeats one message over and over, shows situations that have ended, or
shows a text without saying what it applies to.

## Approaches

| Approach             | Trade-off                                                               |
| -------------------- | ----------------------------------------------------------------------- |
| **A. Tour — chosen** | One situation at a time, with map and text. Needs pick rules and a band |
| B. Fixed view        | Cheap, but dots and lines with no explanation                           |
| C. Overview board    | Most information, but small text and a new layout                       |

The user chose A because the screen is for people passing by.

## The link

The user decided: `?mode=situations&kiosk=<seconds>`, not a key of its own. **The mode in the
link says what `kiosk` runs**: a tour in situations mode, a chase in vehicles mode or with
no mode. `kioskIdle` works as today.

- `KioskSettings` gains `{ kind: "tour"; dwellMs; idleMs }`. `parseKioskSettings` returns
  it when `kiosk` is present and `parseAppMode(params.get("mode"))` is `situations`.
  `kioskView` still wins over `kiosk` and still forces vehicles mode, whatever `mode` says.
- `?kiosk` without a valid number means the kind's default: 180 s for a chase, **30 s**
  for a tour.
- This changes `?mode=situations&kiosk=…`, which today is forced into vehicles mode. The
  first test in `tests/kiosk.spec.ts` pins the old behaviour and is replaced. Links made
  with Copy link are unaffected: the app always writes `mode`, so they say `mode=vehicles`.
- `withKioskParams` writes `kiosk` for both kinds and, whenever settings are given, also
  `mode`: `situations` for a tour, `vehicles` otherwise. Without that, Copy link on a
  paused run whose visitor had switched mode would copy a link to the other kind. With
  null settings it leaves `mode` alone.
- The running session keeps its kind whatever the URL says: a visitor's mode switch
  during a pause does not change the run, and the resume puts the mode back. A page
  reload during such a pause starts the other kind. Accepted **(call)**: a visitor's filter
  change already behaves the same way, and it lasts at most one idle period.

## What is toured

Candidates, evaluated at every pick and never cached:

- in the codespace of the run's setup, if it has one (`matchesCodespace`);
- **active now**: no validity periods, or one that contains now (a missing start or end is
  unbounded). `notYetActive` is not enough: it does not exclude ended periods;
- drawable: on the `mapped` side of `partitionByMappability`;
- with text: a summary, or else a description, from `pickTranslation` **(call)**.

Measured on dev 2026-12-03 with a script approximating these rules: 608 of 695 qualify. NSB
and RUT are about 85% of them, they share only 225 distinct summaries (one occurs 45
times), and only 4 rank above `normal`. So neither random order nor severity order works.

Pick rule, pure, and deterministic but for where a run starts:

- The **headline** is the summary, or the description when there is no summary, as
  `pickTranslation` gives it. The same string is the group key and what the band shows.
- Candidates with the same codespace and headline form one **group**. Each group is
  shown once per **round**; when every current group has been shown, a new round starts.
- Codespaces take turns, in alphabetical order from the one shown last, skipping those with
  nothing left in the round. A run starts at a random one (the user's decision), so a screen
  that restarts does not always begin with the same codespace; a resume goes on in order. Situations without a codespace count as one codespace.
- Within a codespace, the group whose newest member has the latest `creationTime` goes
  first, so a new disruption is shown at that codespace's next turn. A missing time sorts last.
- Within a group, the member shown longest ago, then the newest. Repeated messages thus
  point at a different place each round.
- Ties break on `situationNumber`. Entries for situations no longer in the feed are
  dropped from the round's memory, but only while the feed is live and settled (below): a
  feed that was closed and is refilling must not wipe it.

This chooses what to show next and nothing else. The map keeps drawing every situation in
the codespace, deduplicated exactly as before.

At 30 s, 225 groups take just under two hours.

## A run

A state machine in `src/domain/kioskTour.ts`, with `useTourKiosk` in `src/hooks/`, beside the
fixed view's pair. `kioskSchedule.ts`'s phases are about vehicles and are not extended.

- Phases: `waiting` (nothing to show), `touring` (a situation, since a time), `paused`.
- The feed opens with about 35 frames of 20 situations within half a second. The first
  pick waits until the feed has **settled**, 2 s after the first frame, so it chooses
  from the whole feed. This applies every time the feed opens: a visitor's switch to
  vehicles mode closes and empties it, so that resume passes through `waiting`.
- `touring` ends after the dwell, or at the next tick when the situation leaves the
  candidates (removed, ended, no longer drawable). The dwell is a plain
  timer from the pick and includes the flight **(call)**; the machine gets no landing signal.
- With a single candidate it stays selected and the dwell restarts; the camera does not move.
- Input pauses it through `useKioskInput`. The idle period, or Resume on the pill, resumes
  it with a fresh pick; the round's memory survives a pause.
- A pause within the flight's duration of the pick stops the camera (`map.stop()`). The selection stays, so the
  visitor gets the ordinary detail card for what they were reading.

Start and every resume restore the setup: situations mode, the codespace filter, the
transit network switch, the 2D/3D dimension in force at the start, the phone sheet at
`peek`, both "Affected stops" and "Affected lines" **on** (with both off the tour would
point at nothing) **(call)**, the panel's severity/type/flag facets **empty**, and no map
popup. Clearing the facets at the start too means Start and its copied link show the same.

Stop, only in the Kiosk tool as today, clears the selection and ends in situations mode. The
layer switches stay as the run set them, as for the chase.

## Camera

The tour only calls `setSelected`. `SituationLayers`' existing selection effect stays the
one thing that frames a situation, with the halo and the dimming of the others. While the
tour runs, that fit takes 3 s instead of 800 ms and is `essential`, so a move across the
country can be followed **(call)**. Zoom cap and padding are unchanged.

The machine reads candidates, never `selected`. When `selectionWithin` clears a selection
that left the feed, the situation has left the candidates too and the next tick picks
another. A visitor can only change the selection after their input has paused the run.

## The band

```
┌──────────────────────────────────────────────────────┐
│ Line 81 · Bjørvika                 since 28 Aug 13:18 │
│ Linje 81 stopper ikke på Bjørvika                     │
│ Dette skyldes en hendelse.               RUT · 12/225 │
└──────────────────────────────────────────────────────┘
```

- **What it applies to**, first, because many headlines are only "Ta andre tog": up to
  three distinct line codes and up to two distinct stop names, then "+n". Lines come from
  `affectedLines` and `vehicleJourneys`, stops from all four stop sources. Pure.
- **Headline**: as defined above, one line. **Body**: the description, or else the advice, at
  most two lines; whichever is used must not be `isRedundant` against the headline. Both clamp with an ellipsis (descriptions
  reach 692 characters); nothing scrolls.
- **Since** the start of the active period; omitted when there is none.
- **Severity** only for `severe` and `verySevere`, in the existing severity colour. "normal"
  and "undefined" say nothing to a passer-by **(call)**.
- The codespace id, and the position in the round: groups shown / groups in the round.
- The dwell as the same neutral progress line as the chase.

`KioskBand` is reused with its fixed height as a parameter; a tour's is 152 px **(call)**.
It is mounted for the whole run, `waiting` included, and reports through
`setKioskBandCovered`, so `MapBottomPadding` stays the only writer of the bottom padding.
`SituationDetailPanel` is hidden while the band shows, like the vehicle panel.

On a phone there is no band: the detail sheet stays and only the pill shows, as for a chase.

`waiting` says why:

- "Connecting…" before the first frame;
- "No situations published in this environment" when the feed is `empty` — staging and
  prod today;
- "No current situations to show" when the feed has delivered but nothing qualifies;
- "Situations unavailable, retrying…" when the feed has failed and nothing is held.

## Running for days

`useSituationsSubscription` only adds and updates, so a situation the server has retired
stays until the feed is disabled. And once graphql-ws has used up its own reconnect
attempts, the subscription is not opened again.

- **Pruning.** While the feed is enabled, query `{ situations { situationNumber } }` every
  5 minutes and drop held situations the answer lacks, except those received since the
  request was sent (the hook records each number's last arrival time). Measured on dev, the query and the subscription hold the same set (704
  of 704, at 10 s and 100 s) and the answer is 47 KB. A failed or empty answer drops
  nothing and is logged.
- **Reopening.** When the subscription fails or completes while the feed is enabled, set the
  status to `error` and open it again after 30 s, for as long as the feed is enabled. Each
  attempt has its own iterator and cancel flag; what is held is kept across attempts and
  emptied only when the feed is disabled, as today. The status stays `error` until a frame
  arrives.

Both live in the shared hook and so apply to ordinary situations mode too **(call)**: a tab
left open has the same problem, and the panel would otherwise list what the API no longer
serves. Neither changes a situation the feed does serve.

## The Kiosk tool

Available in both modes, so `RIGHT_RAIL_TOOLS.situations` and its test change. The kinds
offered follow the mode: "Chase vehicles" and "Fixed view" in vehicles mode, only "Tour
situations" in situations mode, where the Kind select is not shown. A paused run is always
shown as what it is, whatever mode the visitor is in, and Copy link copies that run. Its
summary shows the run's own setup filter, not the visitor's, as today.

- "Time per situation": 15 s, 30 s, 1 min, 2 min; default 30 s.
- "Resume after a touch", render quality, Start, Stop and Copy link as today.
- The summary lists the codespace or "All situations"; operator and max data age do not
  apply to situations.

## Testing

- Unit tests for the pure parts: link parsing and writing in both modes, candidates (ended,
  not started, no period), the pick rule (turns, groups, rounds, new arrivals, removals),
  the state machine, band texts, the pruning rule.
- `tests/kiosk.spec.ts`: a `?mode=situations&kiosk=20` link stays in situations mode, hides
  the controls and shows the band; input pauses; a visitor's switch to vehicles is undone
  on resume; Start from the tool in situations mode writes the link. Skip what needs
  content when dev has none. `window.__kiosk.phase` is `touring`, `waiting` or `paused`.
- Checked by eye in both colour schemes, at wall-screen size and phone size.

`.claude/rules/kiosk.md` and the situations feed notes in CLAUDE.md are updated with the change.

## Left to the builder

Component and prop names, how the popup and fit duration are passed to `SituationLayers`,
typography within the band's fixed height, and the order of work.
