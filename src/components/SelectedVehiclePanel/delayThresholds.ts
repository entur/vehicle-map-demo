import {
  DELAY_EARLY,
  DELAY_LATE,
  DELAY_ON_TIME,
} from "../../domain/dataColours.ts";

export type DelayBucket = "ontime" | "late" | "early";

const ON_TIME_TOLERANCE_SECONDS = 60;

export function delayBucket(delaySeconds: number): DelayBucket {
  if (delaySeconds >= ON_TIME_TOLERANCE_SECONDS) return "late";
  if (delaySeconds <= -ON_TIME_TOLERANCE_SECONDS) return "early";
  return "ontime";
}

export function delayColour(bucket: DelayBucket): string {
  switch (bucket) {
    case "late":
      return DELAY_LATE;
    case "early":
      return DELAY_EARLY;
    case "ontime":
      return DELAY_ON_TIME;
  }
}

/** Unsigned: the word gives the direction, and "-3 min early" reads as late. */
export function formatDelay(delaySeconds: number): string {
  const bucket = delayBucket(delaySeconds);
  if (bucket === "ontime") return "On time";
  const minutes = Math.round(Math.abs(delaySeconds) / 60);
  return `${minutes} min ${bucket}`;
}
