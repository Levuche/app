/*
 * The editor's Ask an AI agent panel (src/app/(app)/sites/[workspaceId]/edit/
 * ask-agent.tsx): its steps, the prompt it hands the creator to paste into
 * their AI app, and where this browser remembers how far they got. Kept
 * here, without React, so `npm test` reads it.
 */

/** The panel's steps, in order, in the creator's words. */
export const ASK_AGENT_STEPS = [
  { key: 'connect', title: 'Connect your AI app' },
  { key: 'ask', title: 'Ask it to work on this page' },
  { key: 'see', title: 'See what it changed' },
  { key: 'publish', title: 'Check it and publish' },
] as const;

export type AskAgentStep = (typeof ASK_AGENT_STEPS)[number]['key'];

/** The longest wish the prompt carries, as build_my_page's `about`. */
export const MAX_WISH = 1000;

/**
 * The words the creator copies into their AI app: this page's name,
 * address and site_id, so the agent goes straight to it, then what they'd
 * like, or a request to ask them first. The page's name is the creator's
 * own words, so it goes in quotes on one line.
 */
export function agentPrompt({
  name,
  address,
  siteId,
  wish,
}: {
  name: string;
  address: string;
  siteId: string;
  wish: string;
}) {
  const title = name.replace(/\s+/g, ' ').trim() || 'my page';
  const asked = wish.trim().slice(0, MAX_WISH);
  return [
    `Use the Levuche connector to work on my page “${title}” (${address}, site_id ${siteId}).`,
    'Start with get_page to read its draft.',
    asked
      ? `Then: ${asked}`
      : 'Then ask me what I’d like changed before you change anything.',
    'Keep every change in the draft. When you’re done, tell me what you changed, and give me the page’s private preview link if it has one.',
  ].join('\n\n');
}

/** What this browser remembers of the panel for one page. */
export interface AskAgentProgress {
  /** The step they're on. */
  at: AskAgentStep;
  /** The steps they've marked done. */
  done: AskAgentStep[];
}

export const NO_PROGRESS: AskAgentProgress = { at: 'connect', done: [] };

const KEYS = ASK_AGENT_STEPS.map((step) => step.key) as AskAgentStep[];
const isStep = (value: unknown): value is AskAgentStep =>
  typeof value === 'string' && (KEYS as string[]).includes(value);

/** Where it's kept: in this browser only, per page, never sent anywhere. */
export const progressKey = (workspaceId: string) =>
  `levuche.askAgent.${workspaceId}`;

/** Reads what was kept, or no progress for anything it doesn't know. */
export function readProgress(kept: string | null): AskAgentProgress {
  if (!kept) return NO_PROGRESS;
  try {
    const value: unknown = JSON.parse(kept);
    if (typeof value !== 'object' || value === null) return NO_PROGRESS;
    const { at, done } = value as { at?: unknown; done?: unknown };
    return {
      at: isStep(at) ? at : 'connect',
      done: Array.isArray(done) ? KEYS.filter((key) => done.includes(key)) : [],
    };
  } catch {
    return NO_PROGRESS;
  }
}

/** Marks a step done and moves on to the next one not done yet. */
export function finishStep(
  progress: AskAgentProgress,
  step: AskAgentStep
): AskAgentProgress {
  const done = KEYS.filter(
    (key) => key === step || progress.done.includes(key)
  );
  const after = KEYS.slice(KEYS.indexOf(step) + 1);
  const next =
    after.find((key) => !done.includes(key)) ??
    KEYS.find((key) => !done.includes(key)) ??
    step;
  return { at: next, done };
}

/**
 * The step to show on the editor's button: "2 of 4" once they've started
 * and until every step is done; null before they start and after.
 */
export function stepCount(progress: AskAgentProgress): string | null {
  if (progress.done.length === 0 || progress.done.length === KEYS.length)
    return null;
  return `${KEYS.indexOf(progress.at) + 1} of ${KEYS.length}`;
}
