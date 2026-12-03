import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Config } from "../config/ConfigContext.ts";
import { keepSubscribed } from "../utils/keepSubscribed.ts";
import { subscriptionClientFor } from "./subscriptionClient.ts";

const HOUR = 60 * 60_000;

let online = true;
let connections = 0;

/** A server that acknowledges while `online`, and cannot be reached otherwise. */
class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static live = new Set<FakeSocket>();
  readyState = FakeSocket.CONNECTING;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onerror?: (event: unknown) => void;
  onclose?: (event: unknown) => void;

  constructor() {
    setTimeout(() => {
      if (!online) {
        this.onerror?.(new Error("unreachable"));
        this.drop();
        return;
      }
      connections++;
      FakeSocket.live.add(this);
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    }, 10);
  }
  send(data: string) {
    const { type } = JSON.parse(data) as { type: string };
    const answer = { connection_init: "connection_ack", ping: "pong" }[type];
    if (answer) {
      setTimeout(() => {
        this.onmessage?.({ data: JSON.stringify({ type: answer }) });
      }, 10);
    }
  }
  close() {
    this.drop();
  }
  drop() {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    FakeSocket.live.delete(this);
    this.onclose?.({ code: 1006, reason: "", wasClean: false });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("is back within about a minute of the network, however long it was gone", async () => {
  const client = subscriptionClientFor({
    "vehicle-positions-subscriptions-endpoint": "ws://example.test",
    "vehicle-positions-et-client-name": "test",
  } as Config);
  const stop = keepSubscribed({
    open: () => client.iterate({ query: "subscription { x }" }),
    onEvent: () => {},
    onDown: () => {},
    retryMs: 30_000,
  });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(connections).toBe(1);

  online = false;
  for (const socket of [...FakeSocket.live]) socket.drop();
  await vi.advanceTimersByTimeAsync(10 * HOUR);
  expect(connections).toBe(1);

  online = true;
  await vi.advanceTimersByTimeAsync(70_000);
  expect(connections).toBe(2);
  stop();
});
