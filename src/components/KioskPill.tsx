import { IconButton, Typography } from "@mui/material";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { ReactNode } from "react";
import { formatCountdown } from "../domain/kioskSchedule.ts";
import { FloatingCard } from "./FloatingCard.tsx";
import { SURFACE_INSET } from "./theme.ts";

/** Every kiosk's pill while a visitor has paused it; it cannot stop one. */
export function KioskPausedPill({
  resumesInMs,
  onResume,
}: {
  resumesInMs: number;
  onResume: () => void;
}) {
  return (
    <KioskPill
      action={
        <IconButton
          size="small"
          aria-label="Resume kiosk"
          onClick={onResume}
          sx={{ my: -0.5, mr: -1 }}
        >
          <PlayArrowIcon fontSize="small" />
        </IconButton>
      }
    >
      Kiosk paused · resumes in {formatCountdown(resumesInMs)}
    </KioskPill>
  );
}

export function KioskPill({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <FloatingCard
      role="status"
      sx={{
        position: "absolute",
        top: SURFACE_INSET,
        left: 0,
        right: 0,
        mx: "auto",
        width: "fit-content",
        maxWidth: `calc(100% - ${8 * SURFACE_INSET}px)`,
        zIndex: 4,
        px: 2,
        py: 1,
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      {/* Tabular figures, so the countdown does not move the button. */}
      <Typography
        variant="body2"
        noWrap
        sx={{ fontVariantNumeric: "tabular-nums" }}
      >
        {children}
      </Typography>
      {action}
    </FloatingCard>
  );
}
