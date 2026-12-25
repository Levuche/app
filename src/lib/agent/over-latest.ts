import { McpToolError } from '@buildbase/sdk/mcp';

/**
 * Agents often send calls side by side, and some of what they change is
 * stored as one value: the design, or what a shared link shows. A tool that
 * reads such a value, changes a part and writes it back would undo a save
 * that landed in between (#1504). So it saves only over the value it read,
 * throws `ChangedMeanwhile` when that's gone, and `overLatest` runs it again
 * from the start, on the newest value.
 */
export class ChangedMeanwhile extends Error {}

/**
 * How often a tool starts again. Of calls sent at once, one gets through in
 * each round, so this is about how many can land at the same moment.
 */
const TRIES = 12;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * `change`, run again whenever another save came in between: wraps a tool's
 * `execute`, or any part of one that reads and saves.
 */
export function overLatest<Sent extends unknown[], Answer>(
  change: (...sent: Sent) => Promise<Answer>
): (...sent: Sent) => Promise<Answer> {
  return async (...sent) => {
    for (let tries = 1; ; tries++) {
      try {
        return await change(...sent);
      } catch (error) {
        if (!(error instanceof ChangedMeanwhile)) throw error;
        if (tries === TRIES)
          throw new McpToolError(
            'Something else kept changing this while you were saving. Read it again with get_design and send the change again.',
            { code: 'conflict' }
          );
        // Apart from each other, so the same calls don't meet again.
        await pause(Math.random() * 20 * tries);
      }
    }
  };
}
