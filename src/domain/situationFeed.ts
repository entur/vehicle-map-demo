/**
 * The held situations the server has retired: those its current list lacks.
 *
 * `arrivedAt` is when each held situation last arrived. One that arrived
 * since the list was requested is kept, as the list may be older than it. An
 * empty list retires nothing: it is far more likely a server that has just
 * restarted than a country without a single situation.
 */
export function retiredSituations(
  arrivedAt: ReadonlyMap<string, number>,
  served: readonly string[],
  requestedAt: number,
): string[] {
  if (served.length === 0) return [];
  const current = new Set(served);
  return [...arrivedAt]
    .filter(([id, arrived]) => !current.has(id) && arrived < requestedAt)
    .map(([id]) => id);
}
