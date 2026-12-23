// Work done a few at a time: faster than one after another, without asking
// the database or the bucket for everything at once.

/** Runs `work` over `items`, `limit` at a time. */
export async function inTurns<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    })
  );
}
