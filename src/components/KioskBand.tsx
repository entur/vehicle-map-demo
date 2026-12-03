import { Box } from "@mui/material";
import { ReactNode, useLayoutEffect, useRef } from "react";
import { FloatingCard } from "./FloatingCard.tsx";
import { SURFACE_INSET } from "./theme.ts";

/** Clear space kept between the band's top edge and the chased vehicle. */
const BAND_VEHICLE_GAP = 12;

/**
 * The band across the bottom of a wall screen. Its `height` is fixed by the
 * kiosk that draws it, so that what it shows never changes it: its height is
 * the map's bottom padding, and every padding change jumps the camera.
 */
export function KioskBand({
  height,
  bottom,
  onCoveredChange,
  progress,
  pulsing,
  children,
}: {
  height: number;
  bottom: number;
  onCoveredChange: (px: number) => void;
  progress: number | null;
  pulsing: boolean;
  children: ReactNode;
}) {
  // Reported like the HUD's, so MapBottomPadding — still the only writer of
  // the bottom padding — centres the chase in the map above the band.
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const band = ref.current;
    if (!band) return;
    const report = () =>
      onCoveredChange(Math.ceil(bottom + band.offsetHeight + BAND_VEHICLE_GAP));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(band);
    return () => {
      observer.disconnect();
      onCoveredChange(0);
    };
  }, [bottom, onCoveredChange]);

  return (
    <Box
      ref={ref}
      sx={{
        position: "absolute",
        left: SURFACE_INSET,
        right: SURFACE_INSET,
        bottom,
        zIndex: 2,
        pointerEvents: "none",
      }}
    >
      <FloatingCard
        role="region"
        aria-label="Kiosk"
        sx={{
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          gap: 4,
          height,
          px: 3,
          py: 2.5,
          boxSizing: "border-box",
        }}
      >
        {progress !== null && (
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              height: 3,
              width: `${progress * 100}%`,
              bgcolor: "text.secondary",
              transition: "width 1s linear",
              ...(pulsing && {
                animation: "kiosk-pulse 1.6s ease-in-out infinite",
                "@keyframes kiosk-pulse": {
                  "0%, 100%": { opacity: 1 },
                  "50%": { opacity: 0.35 },
                },
              }),
            }}
          />
        )}
        {children}
      </FloatingCard>
    </Box>
  );
}
