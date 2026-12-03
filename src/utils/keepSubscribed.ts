/**
 * Reads a subscription for as long as it is wanted: when the stream fails or
 * completes, opens it again after `retryMs`, however many times it takes.
 *
 * graphql-ws reconnects by itself after a dropped socket, but gives up after
 * a few attempts, which a screen left running for days will outlast.
 *
 * `onDown` gets what the stream failed with, or null when it completed.
 * Returns the stop function; nothing is called after it.
 */
export function keepSubscribed<T>({
  open,
  onEvent,
  onDown,
  retryMs,
}: {
  open: () => AsyncIterableIterator<T>;
  onEvent: (event: T) => void;
  onDown: (error: unknown) => void;
  retryMs: number;
}): () => void {
  let stopped = false;
  let stream: AsyncIterableIterator<T> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    let failure: unknown = null;
    try {
      stream = open();
      for await (const event of stream) {
        // An event already in the queue when the stream is returned can
        // still be delivered once.
        if (stopped) return;
        onEvent(event);
      }
    } catch (error) {
      failure = error;
    }
    if (stopped) return;
    onDown(failure);
    timer = setTimeout(run, retryMs);
  };
  run();

  return () => {
    stopped = true;
    clearTimeout(timer);
    stream?.return?.();
  };
}
