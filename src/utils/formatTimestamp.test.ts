import { describe, expect, it } from "vitest";
import { formatTimestamp } from "./formatTimestamp.ts";

describe("formatTimestamp", () => {
  it("shows a UTC timestamp in Norwegian winter time", () => {
    expect(formatTimestamp("2026-12-29T09:42:40.471Z", "Europe/Oslo")).toBe(
      "29 Dec 2026, 10:42:40 (UTC+1)",
    );
  });

  it("follows daylight saving time", () => {
    expect(formatTimestamp("2026-07-01T09:42:40Z", "Europe/Oslo")).toBe(
      "1 Jul 2026, 11:42:40 (UTC+2)",
    );
  });

  it("moves the date when local time is past midnight", () => {
    expect(formatTimestamp("2026-12-29T23:30:00Z", "Europe/Oslo")).toBe(
      "30 Dec 2026, 00:30:00 (UTC+1)",
    );
  });

  it("converts a timestamp published with an offset", () => {
    expect(formatTimestamp("2026-12-29T10:42:40+01:00", "UTC")).toMatch(
      // Engines differ on whether a zero offset is written out.
      /^29 Dec 2026, 09:42:40 \(UTC(\+0)?\)$/,
    );
  });

  it("returns null for a value it cannot read", () => {
    expect(formatTimestamp("not a time")).toBeNull();
  });
});
