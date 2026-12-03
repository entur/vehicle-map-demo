import { Box, Typography } from "@mui/material";
import { SEVERITY_SEVERE } from "../domain/dataColours.ts";
import { KioskConfig } from "../domain/kioskSchedule.ts";
import { TourPhase } from "../domain/kioskTour.ts";
import { tourText, tourWaitingText } from "../domain/kioskTourText.ts";
import { SituationsStatus } from "../hooks/useSituationsSubscription.ts";
import { useNow } from "../hooks/useNow.ts";
import { NationalSituation } from "../types.ts";
import { KioskBand } from "./KioskBand.tsx";
import { KioskPausedPill, KioskPill } from "./KioskPill.tsx";

const CLOCK_MS = 1000;
/**
 * Fits what the situation applies to, its headline and two lines of body
 * inside the card's padding; `LINE` below is measured out for it.
 */
const BAND_HEIGHT = 152;
/** Type sizes and line heights in px: 20 + 36 + 2 × 26 = 108 of the 112 free. */
const LINE = {
  small: { fontSize: 16, lineHeight: "20px" },
  headline: { fontSize: 28, lineHeight: "36px", fontWeight: 700 },
  body: { fontSize: 19, lineHeight: "26px" },
} as const;

type KioskTourOverlayProps = {
  phase: TourPhase;
  config: KioskConfig;
  /** The situation on show, while the feed holds it. */
  situation: NationalSituation | null;
  status: SituationsStatus;
  /** How many situations the feed holds. */
  held: number;
  narrow: boolean;
  /** px off the map's bottom edge, clear of the attribution (`sheetBottom`). */
  bottom: number;
  /** px of the map's bottom edge the band hides, 0 when it is gone. */
  onCoveredChange: (px: number) => void;
  /** Resume the kiosk now, from the paused pill. */
  onResume: () => void;
};

/**
 * What a wall screen shows on a tour of the situations: a band across the
 * bottom with the one the map is framing, and a small pill while a visitor has
 * paused it. On a phone only the pill; the detail sheet stays.
 */
export function KioskTourOverlay({
  phase,
  config,
  situation,
  status,
  held,
  narrow,
  bottom,
  onCoveredChange,
  onResume,
}: KioskTourOverlayProps) {
  const now = useNow(CLOCK_MS);

  if (phase.kind === "paused") {
    return (
      <KioskPausedPill
        resumesInMs={Math.max(0, config.idleMs - (now - phase.lastInputAt))}
        onResume={onResume}
      />
    );
  }
  const waiting =
    phase.kind === "waiting"
      ? tourWaitingText(phase.reason, status, held)
      : null;
  if (narrow) return waiting && <KioskPill>{waiting}</KioskPill>;
  return (
    <KioskBand
      height={BAND_HEIGHT}
      bottom={bottom}
      onCoveredChange={onCoveredChange}
      progress={
        phase.kind === "touring"
          ? Math.min(1, Math.max(0, (now - phase.since) / config.dwellMs))
          : null
      }
      pulsing={false}
    >
      {waiting && <Typography variant="h5">{waiting}</Typography>}
      {phase.kind === "touring" && situation && (
        <SituationCaption
          situation={situation}
          now={now}
          place={`${phase.position}/${phase.total}`}
        />
      )}
    </KioskBand>
  );
}

function SituationCaption({
  situation,
  now,
  place,
}: {
  situation: NationalSituation;
  now: number;
  place: string;
}) {
  const text = tourText(situation, now);
  return (
    <>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {text.appliesTo && (
          <Typography noWrap sx={{ ...LINE.small, color: "text.secondary" }}>
            {text.appliesTo}
          </Typography>
        )}
        <Typography noWrap sx={LINE.headline}>
          {text.headline}
        </Typography>
        {text.body && (
          <Typography
            sx={{
              ...LINE.body,
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 2,
              overflow: "hidden",
            }}
          >
            {text.body}
          </Typography>
        )}
      </Box>
      <Box
        sx={{
          ...LINE.small,
          flexShrink: 0,
          textAlign: "right",
          color: "text.secondary",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {text.severity && (
          <Box sx={{ color: SEVERITY_SEVERE, fontWeight: 700 }}>
            {text.severity}
          </Box>
        )}
        {text.sinceMs !== null && <Box>since {formatSince(text.sinceMs)}</Box>}
        <Box>{[text.codespaceId, place].filter(Boolean).join(" · ")}</Box>
      </Box>
    </>
  );
}

/** "28 Aug, 13:18". */
function formatSince(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
