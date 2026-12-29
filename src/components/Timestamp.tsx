import { Box } from "@mui/material";
import { formatTimestamp } from "../utils/formatTimestamp.ts";

/**
 * A feed timestamp in local time, with the value as published beneath it: the
 * feed publishes UTC, which was being read as local time. A value that cannot
 * be read as a time is shown as published.
 */
export function Timestamp({ iso }: { iso: string | null | undefined }) {
  const local = iso ? formatTimestamp(iso) : null;
  if (!local) return <>{iso}</>;
  return (
    <>
      {/* The situation panel breaks anywhere, which split "(UTC+2)" in two. */}
      <Box component="span" sx={{ wordBreak: "normal" }}>
        {local}
      </Box>
      <Box
        component="span"
        sx={{ display: "block", fontSize: "0.8em", color: "text.secondary" }}
      >
        {iso}
      </Box>
    </>
  );
}
