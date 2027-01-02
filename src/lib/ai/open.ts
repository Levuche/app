// Who sees the built-in AI's box, asked the same way by the editor's screen
// and by the route that answers it.
import { isStaff } from '../staff.ts';
import type { AiSettings } from './store.ts';

type Person = Parameters<typeof isStaff>[0];

/**
 * Whether this person may ask the AI: everyone who may edit the page once
 * the team opened it, the Levuche team until then, and nobody while every
 * AI's share is 0.
 */
export function aiOpenFor(settings: AiSettings, user: Person): boolean {
  if (!settings.providers.some((one) => one.weight > 0)) return false;
  return settings.openTo === 'everyone' || isStaff(user);
}
