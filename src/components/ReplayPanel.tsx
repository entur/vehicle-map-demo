import { useId, useState } from "react";
import {
  Box,
  Button,
  MenuItem,
  Slider,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import HistoryIcon from "@mui/icons-material/History";
import {
  localDateOf,
  localTimeOn,
  minutesIntoLocalDay,
  Replay,
  REPLAY_SPEEDS,
} from "../domain/replay.ts";
import { replayNow } from "../utils/feedClock.ts";
import { useFeedTime } from "../hooks/useFeedTime.ts";
import { useReplayDays } from "../hooks/useReplayDays.ts";
import { FloatingCard } from "./FloatingCard.tsx";

const LAST_MINUTE = 24 * 60 - 1;
/** Where a replay is offered to start when none is playing. */
const DEFAULT_MINUTES = 8 * 60;

const formatTime = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

const formatDay = (date: string) =>
  new Date(localTimeOn(date, 0)).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const formatMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

type Props = {
  replay: Replay | null;
  setReplay: (replay: Replay | null) => void;
};

/**
 * Picks the moment and speed of a replay and moves it. Everything that moves
 * a replay already playing starts it again from the new moment, from where it
 * has got to for a change of speed; while live, the choices wait for "Start
 * replay".
 */
export function ReplayPanel({ replay, setReplay }: Props) {
  const days = useReplayDays(true);
  const feedTime = useFeedTime(replay);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedMinutes, setPickedMinutes] = useState(DEFAULT_MINUTES);
  const [pickedSpeed, setPickedSpeed] = useState(1);
  // Where the slider is held while dragged: the replay moves on release.
  const [dragMinutes, setDragMinutes] = useState<number | null>(null);
  const dayLabelId = useId();
  const timeLabelId = useId();
  const speedLabelId = useId();

  const available = days.state === "loaded" ? days.days : [];
  const day =
    feedTime !== null
      ? localDateOf(feedTime)
      : (pickedDay ?? available[available.length - 1] ?? null);
  const minutes =
    dragMinutes ??
    (feedTime !== null ? minutesIntoLocalDay(feedTime) : pickedMinutes);
  const speed = replay?.speed ?? pickedSpeed;
  const dayOptions =
    day && !available.includes(day) ? [...available, day].sort() : available;

  const play = (fromMs: number, nextSpeed = speed) =>
    setReplay({ fromMs, speed: nextSpeed });

  const moveTo = (nextDay: string, nextMinutes: number) => {
    if (replay) play(localTimeOn(nextDay, nextMinutes));
    else {
      setPickedDay(nextDay);
      setPickedMinutes(nextMinutes);
    }
  };

  const jump = (deltaMinutes: number) => {
    if (replay) play(replayNow(replay) + deltaMinutes * 60_000);
    else
      setPickedMinutes(
        Math.min(LAST_MINUTE, Math.max(0, pickedMinutes + deltaMinutes)),
      );
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Typography variant="body2" role="status">
        {feedTime !== null
          ? `Replaying ${formatTime(feedTime)} at ${speed}×`
          : "Live. Pick a day and time to see the vehicles as they were."}
      </Typography>

      <Box>
        <Typography variant="subtitle2" id={dayLabelId}>
          Day
        </Typography>
        {days.state === "failed" ? (
          <Typography variant="caption" color="error" component="p">
            Could not read the days that can be replayed: {days.message}
          </Typography>
        ) : (
          <TextField
            select
            fullWidth
            size="small"
            value={day ?? ""}
            disabled={days.state === "loading"}
            onChange={(event) => moveTo(event.target.value, minutes)}
            slotProps={{ htmlInput: { "aria-labelledby": dayLabelId } }}
            sx={{ mt: 1 }}
          >
            {dayOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {formatDay(option)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Box>

      <Box>
        <Typography variant="subtitle2" id={timeLabelId}>
          Time {formatMinutes(minutes)}
        </Typography>
        <Slider
          value={minutes}
          min={0}
          max={LAST_MINUTE}
          step={1}
          disabled={!day}
          marks={[0, 6, 12, 18].map((h) => ({
            value: h * 60,
            label: `${String(h).padStart(2, "0")}:00`,
          }))}
          valueLabelDisplay="auto"
          valueLabelFormat={formatMinutes}
          getAriaValueText={formatMinutes}
          aria-labelledby={timeLabelId}
          onChange={(_, value) => setDragMinutes(value as number)}
          onChangeCommitted={(_, value) => {
            setDragMinutes(null);
            if (day) moveTo(day, value as number);
          }}
          sx={{ mx: 1, width: "calc(100% - 16px)" }}
        />
        <Box sx={{ display: "flex", gap: 0.5 }}>
          {[-15, -1, 1, 15].map((delta) => (
            <Button
              key={delta}
              size="small"
              variant="outlined"
              disabled={!day}
              onClick={() => jump(delta)}
              sx={{ flex: 1, minWidth: 0, px: 0.5, whiteSpace: "nowrap" }}
            >
              {delta > 0 ? "+" : "−"}
              {Math.abs(delta)} min
            </Button>
          ))}
        </Box>
      </Box>

      <Box>
        <Typography variant="subtitle2" id={speedLabelId}>
          Speed
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={speed}
          aria-labelledby={speedLabelId}
          onChange={(_, next: number | null) => {
            if (next === null) return;
            if (replay) play(replayNow(replay), next);
            else setPickedSpeed(next);
          }}
          sx={{ mt: 1 }}
        >
          {REPLAY_SPEEDS.map((option) => (
            <ToggleButton key={option} value={option}>
              {option}×
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>

      {replay ? (
        <Button variant="contained" onClick={() => setReplay(null)}>
          Back to live
        </Button>
      ) : (
        <Button
          variant="contained"
          startIcon={<HistoryIcon />}
          disabled={!day}
          onClick={() => day && play(localTimeOn(day, minutes))}
        >
          Start replay
        </Button>
      )}
    </Box>
  );
}

/**
 * Under the mode switch while a replay plays, so it is never mistaken for the
 * live feed; opens the replay tool.
 */
export function ReplayPill({
  replay,
  onOpen,
}: {
  replay: Replay;
  onOpen: () => void;
}) {
  const feedTime = useFeedTime(replay) ?? replay.fromMs;
  return (
    <FloatingCard sx={{ padding: 0.5 }}>
      <Button
        size="small"
        startIcon={<HistoryIcon fontSize="small" />}
        onClick={onOpen}
        aria-label={`Replay at ${formatTime(feedTime)}, ${replay.speed} times as fast. Open the replay tool`}
        sx={{ textTransform: "none", fontVariantNumeric: "tabular-nums" }}
      >
        Replay · {formatTime(feedTime)} · {replay.speed}×
      </Button>
    </FloatingCard>
  );
}
