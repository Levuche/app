/*
 * Saves that are still on their way when somebody goes from one course screen
 * to the next: Publish waits for them, so it reads the lesson they just left
 * as they left it.
 */
const going = new Set<Promise<unknown>>();

export function leaving(save: Promise<unknown>): void {
  const one: Promise<unknown> = save
    .catch(() => {})
    .finally(() => going.delete(one));
  going.add(one);
}

/** Resolves once they're all through; true when there was one. */
export async function settled(): Promise<boolean> {
  if (!going.size) return false;
  await Promise.all(going);
  return true;
}
