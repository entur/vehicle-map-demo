import { expect, it } from "vitest";
import { retiredSituations } from "./situationFeed.ts";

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
