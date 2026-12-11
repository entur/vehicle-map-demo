import { describe, expect, it } from "vitest";
import {
  replaySubscriptionClientFor,
  subscriptionClientFor,
  webSocketUrl,
} from "./subscriptionClient.ts";
import { Config } from "../config/ConfigContext.ts";

function config(overrides: Partial<Config> = {}): Config {
  return {
    "vehicle-positions-graphql-endpoint": "https://example.test/graphql",
    "vehicle-positions-subscriptions-endpoint":
      "wss://example.test/subscriptions",
    "vehicle-positions-et-client-name": "test-client",
    "nib-token-endpoint": "https://example.test/token",
    "weather-nowcast-endpoint": "https://example.test/nowcast",
    "vehicle-replay-subscriptions-endpoint": "",
    "vehicle-replay-graphql-endpoint": "",
    ...overrides,
  };
}

describe("subscriptionClientFor", () => {
  it("shares one client between callers with the same config", () => {
    // Each client owns a WebSocket, so a client per component means a socket
    // per mounted popup, panel and feed.
    expect(subscriptionClientFor(config())).toBe(
      subscriptionClientFor(config()),
    );
  });

  it("keeps separate clients for separate endpoints", () => {
    expect(
      subscriptionClientFor(
        config({
          "vehicle-positions-subscriptions-endpoint":
            "wss://other.test/subscriptions",
        }),
      ),
    ).not.toBe(subscriptionClientFor(config()));
  });

  it("keeps separate clients for separate client names", () => {
    // The name is sent as a connection header, so it is part of the socket.
    expect(
      subscriptionClientFor(
        config({ "vehicle-positions-et-client-name": "another-client" }),
      ),
    ).not.toBe(subscriptionClientFor(config()));
  });
});

describe("replaySubscriptionClientFor", () => {
  it("is null where no replay endpoint is configured", () => {
    expect(
      replaySubscriptionClientFor(config(), "http://localhost:5173/"),
    ).toBeNull();
  });

  it("is its own client, shared between callers", () => {
    const replay = config({
      "vehicle-replay-subscriptions-endpoint": "/replay/subscriptions",
    });
    const client = replaySubscriptionClientFor(
      replay,
      "http://localhost:5173/",
    );
    expect(client).not.toBeNull();
    expect(client).toBe(
      replaySubscriptionClientFor(replay, "http://localhost:5173/"),
    );
    expect(client).not.toBe(subscriptionClientFor(replay));
  });
});

describe("webSocketUrl", () => {
  it("takes a path on the page's host, as a WebSocket URL", () => {
    expect(
      webSocketUrl(
        "/replay/subscriptions",
        "http://localhost:5173/?mode=vehicles",
      ),
    ).toBe("ws://localhost:5173/replay/subscriptions");
    expect(webSocketUrl("/replay/subscriptions", "https://example.test/")).toBe(
      "wss://example.test/replay/subscriptions",
    );
  });

  it("keeps a full WebSocket URL as it is", () => {
    expect(
      webSocketUrl(
        "wss://api.example.test/subscriptions",
        "http://localhost:5173/",
      ),
    ).toBe("wss://api.example.test/subscriptions");
  });
});
