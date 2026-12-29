/**
 * "29 Dec 2026, 10:42:40 (UTC+1)" in the viewer's time zone; null when the
 * value cannot be read as a time. `timeZone` is for tests.
 */
export function formatTimestamp(iso: string, timeZone?: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date
    .toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "shortOffset",
      timeZone,
    })
    .replace(/ GMT(\S*)$/, " (UTC$1)");
}
