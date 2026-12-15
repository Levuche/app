// One more try when a service says it's busy, for the calls every signed-in
// request makes to Buildbase (scale check, Dec 2026). Buildbase limits calls
// per address (500 every 3 seconds), and the app's Workers share addresses,
// so a rush of creators can meet a 429 that clears a moment later.

/** Statuses that mean "try again shortly", not "no". */
const BUSY = new Set([429, 502, 503, 504]);

export const isBusy = (error: unknown) =>
  BUSY.has(Number((error as { status?: unknown } | null)?.status));

/**
 * Runs `work`, and once more after a short wait (with jitter, so a rush
 * doesn't retry in step) when it fails busy. Any other failure, or a second
 * busy one, is thrown as it came.
 */
export async function retryBusy<T>(
  work: () => Promise<T>,
  { waitMs = 300, sleep = wait }: { waitMs?: number; sleep?: typeof wait } = {}
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!isBusy(error)) throw error;
    await sleep(waitMs + Math.floor(Math.random() * waitMs));
    return work();
  }
}

function wait(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms));
}
