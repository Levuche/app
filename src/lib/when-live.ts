/**
 * When a change made in Settings reaches visitors (#697; owner, 24 Dec
 * 2026): Settings keeps its Save buttons, because some of its changes are
 * public at once, and each setting visitors see says which it is, in one
 * wording. `publish`: saved to the draft. `now`: the live page changes with
 * the save.
 */
export const WHEN_LIVE = {
  publish: 'Changes show on your page once you publish.',
  now: 'Changes show on your live page straight away, with no publish.',
} as const;

export type WhenLive = keyof typeof WHEN_LIVE;
