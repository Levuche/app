'use server';

import { aiStore } from '@/lib/ai/store';
import { fromFirst } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

/*
 * What the person does with the built-in AI's last change (ask-ai.tsx):
 * stops it, puts the page back, or says whether it was any good.
 */

type Answer = { ok: true } | { error: string };
const EDIT = {
  workspace: fromFirst,
  refused: (error: string): Answer => ({ error }),
};

/** Puts the page back as it was before the AI's last request on it. */
export const undoAi = siteAction(
  'edit',
  EDIT,
  async (
    { site },
    _workspaceId: string,
    pageId: string,
    requestId: string
  ): Promise<Answer> => {
    const store = aiStore(await database());
    const where = { siteId: site.id, pageId: String(pageId) };
    let undone = await store.undo(where, String(requestId));
    // Just stopped: the AI's last answer may still be on its way.
    for (let tries = 0; undone === 'working' && tries < 16; tries += 1) {
      await new Promise((next) => setTimeout(next, 500));
      undone = await store.undo(where, String(requestId));
    }
    if (undone === 'done') return { ok: true };
    return {
      error:
        undone === 'changed'
          ? 'The page was changed after the AI finished, so undoing would lose that. Ask the AI to change it back, or edit it yourself.'
          : undone === 'working'
            ? 'The AI is still finishing. Try again in a moment.'
            : 'There’s nothing to undo any more.',
    };
  }
);

/** Stops the AI before its next change (src/lib/ai/run.ts). */
export const stopAi = siteAction(
  'edit',
  EDIT,
  async (
    { site, userId },
    _workspaceId: string,
    requestId: string
  ): Promise<Answer> => {
    await aiStore(await database()).stop(String(requestId), site.id, userId);
    return { ok: true };
  }
);

/** Notes whether the person liked what the AI did. */
export const rateAi = siteAction(
  'edit',
  EDIT,
  async (
    { site, userId },
    _workspaceId: string,
    requestId: string,
    good: boolean
  ): Promise<Answer> => {
    await aiStore(await database()).rate(
      String(requestId),
      site.id,
      userId,
      good ? 1 : -1
    );
    return { ok: true };
  }
);
