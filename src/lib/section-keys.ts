/*
 * Sections that can't show anything until another service gives Levuche a
 * key (docs/DEPLOY.md). Until this Worker has it, nobody is offered the
 * section: not in Add a section, a gallery's component link or an agent's
 * list. A page that has one already keeps it. The same goes for a Membership
 * until this deploy sells them (membershipsOn).
 */
import { membershipsOn } from './selling/switches.ts';
import { twitchKey } from './twitch.ts';

/** The sections this Worker has no key for, or doesn't sell yet. */
export const withoutKey = (
  env: Readonly<Record<string, unknown>>
): readonly string[] => [
  ...(twitchKey(env) ? [] : ['live-status']),
  ...(membershipsOn(env) ? [] : ['pricing-table']),
];
