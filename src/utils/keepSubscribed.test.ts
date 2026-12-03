import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepSubscribed } from "./keepSubscribed.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("passes events on, then reopens after a failure and after a completion", async () => {
  const failure = new Error("down");
  const streams = [
    async function* () {
      yield 1;
      throw failure;
    },
    async function* () {
      yield 2;
    },
    async function* () {
      yield 3;
      await new Promise(() => {});
    },
  ];
  const open = vi.fn(() => streams[open.mock.calls.length - 1]());
  const events: number[] = [];
  const downs: unknown[] = [];
  keepSubscribed<number>({
    open,
    onEvent: (event) => events.push(event),
    onDown: (error) => downs.push(error),
    retryMs: 30_000,
  });
  await vi.advanceTimersByTimeAsync(29_999);
  expect(open).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(open).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(events).toEqual([1, 2, 3]);
  expect(downs).toEqual([failure, null]);
});

it("keeps retrying for as long as it fails", async () => {
  const open = vi.fn(async function* (): AsyncGenerator<number> {
    yield* [];
    throw new Error("down");
  });
  keepSubscribed({ open, onEvent: vi.fn(), onDown: vi.fn(), retryMs: 30_000 });
  await vi.advanceTimersByTimeAsync(30_000 * 100);
  expect(open).toHaveBeenCalledTimes(101);
});

it("never reopens once stopped during the wait", async () => {
  const open = vi.fn(async function* (): AsyncGenerator<number> {});
  const onDown = vi.fn();
  const stop = keepSubscribed({
    open,
    onEvent: vi.fn(),
    onDown,
    retryMs: 30_000,
  });
  await vi.advanceTimersByTimeAsync(1_000);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(open).toHaveBeenCalledTimes(1);
  expect(onDown).toHaveBeenCalledTimes(1);
});

it("returns the iterator and drops late events when stopped", async () => {
  let deliver: (result: IteratorResult<number>) => void = () => {};
  const iterator: AsyncIterableIterator<number> = {
    next: () => new Promise((resolve) => (deliver = resolve)),
    return: vi.fn(async () => ({ done: true as const, value: undefined })),
    [Symbol.asyncIterator]() {
      return this;
    },
  };
  const onEvent = vi.fn();
  const onDown = vi.fn();
  const stop = keepSubscribed({
    open: () => iterator,
    onEvent,
    onDown,
    retryMs: 30_000,
  });
  stop();
  deliver({ done: false, value: 1 });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(iterator.return).toHaveBeenCalled();
  expect(onEvent).not.toHaveBeenCalled();
  expect(onDown).not.toHaveBeenCalled();
});
