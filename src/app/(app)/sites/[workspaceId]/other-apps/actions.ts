'use server';

import { revalidatePath } from 'next/cache';
import {
  cleanSendUrl,
  eventAddresses,
  eventSendsOn,
  MAX_ADDRESSES,
  pickedEvents,
  sendDue,
  TESTS_PER_HOUR,
} from '@/lib/event-sends';
import { appUrl } from '@/lib/site';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

/*
 * The other apps a page sends its events to (src/lib/event-sends.ts). The
 * owner and admins only (`sendEvents`), checked with Buildbase on every
 * call, whatever the page showed.
 */

export interface AppsState {
  /** What's in the box: what was typed when it failed. */
  url: string;
  said?: string;
  failed?: string;
  /** The signing key, the one time it's shown. */
  key?: string;
}

const NOT_THERE = 'That address isn’t on this page any more. Reload to see.';
const OFF = 'Sending events to other apps isn’t on yet.';

const guard = {
  workspace: fromForm,
  refused: (failed: string, _: AppsState, form: FormData): AppsState => ({
    url: String(form.get('url') ?? ''),
    failed,
  }),
};

type Site = { site: { id: string; workspaceId: string }; userId: string };

const idOf = (form: FormData) => String(form.get('id') ?? '').slice(0, 40);

/** The page's addresses, or null where this isn't switched on. */
async function addressesOf({ site }: Site) {
  if (!eventSendsOn()) return null;
  const db = await database();
  return { db, addresses: eventAddresses(db, site.id) };
}

const redraw = ({ site }: Site) =>
  revalidatePath(`/sites/${site.workspaceId}/other-apps`);

/** Adds an address with the events ticked for it. */
export const addApp = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const typed = String(form.get('url') ?? '');
    const at = await addressesOf(access);
    if (!at) return { url: typed, failed: OFF };
    const url = cleanSendUrl(typed);
    if (!url)
      return {
        url: typed,
        failed:
          'That address can’t be used. Copy the whole address from the other app: it starts with https://.',
      };
    const events = pickedEvents(form.getAll('event'));
    if (!events.length)
      return { url: typed, failed: 'Choose at least one event to send.' };
    const added = await at.addresses.add(url, events, access.userId);
    if (added === 'there')
      return { url: typed, failed: 'This page already sends events there.' };
    if (added === 'too-many')
      return {
        url: typed,
        failed: `A page can send to ${MAX_ADDRESSES} addresses. Remove one first.`,
      };
    redraw(access);
    return {
      url: '',
      said: 'Added. Send a test to see it arrive.',
      key: added.secret,
    };
  }
);

/** Changes which events an address gets. */
export const changeAppEvents = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    const events = pickedEvents(form.getAll('event'));
    if (!events.length)
      return {
        url: '',
        failed: 'Choose at least one event, or remove the address.',
      };
    if (!(await at.addresses.setEvents(idOf(form), events)))
      return { url: '', failed: NOT_THERE };
    redraw(access);
    return { url: '', said: 'Saved.' };
  }
);

/** Sends one made-up event now and says how the other app took it. */
export const testApp = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    const id = idOf(form);
    const there = (await at.addresses.list()).find((one) => one.id === id);
    if (!there) return { url: '', failed: NOT_THERE };
    if (there.pausedAt)
      return { url: '', failed: 'Choose Start again first, then send a test.' };
    const send = await at.addresses.test(id);
    if (!send)
      return {
        url: '',
        failed: `You can send ${TESTS_PER_HOUR} tests an hour. Try again later.`,
      };
    const run = await sendDue(at.db, { appUrl }, { ids: [send] });
    redraw(access);
    return run.sent
      ? { url: '', said: 'Sent. The other app took it.' }
      : {
          url: '',
          failed:
            'The other app didn’t take it. Check it’s switched on and that the address is right.',
        };
  }
);

/** Makes a new signing key; the one before stops at once. */
export const newAppKey = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    const key = await at.addresses.newSecret(idOf(form));
    return key
      ? { url: '', said: 'Made a new key. The old one no longer works.', key }
      : { url: '', failed: NOT_THERE };
  }
);

/** Starts an address that stopped. */
export const resumeApp = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    if (!(await at.addresses.resume(idOf(form))))
      return { url: '', failed: NOT_THERE };
    redraw(access);
    return { url: '', said: 'Started again. New events go there from now on.' };
  }
);

/** Removes an address, and what it still had to send. */
export const removeApp = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    // Removing one works even where this was switched off meanwhile.
    const addresses =
      at?.addresses ?? eventAddresses(await database(), access.site.id);
    await addresses.remove(idOf(form));
    redraw(access);
    return { url: '', said: 'Removed.' };
  }
);

/** Sends one that was given up on again. */
export const sendAgain = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    const id = idOf(form);
    if (!(await at.addresses.again(id)))
      return { url: '', failed: 'There’s nothing left to send again here.' };
    const run = await sendDue(at.db, { appUrl }, { ids: [id] });
    redraw(access);
    return run.sent
      ? { url: '', said: 'Sent.' }
      : {
          url: '',
          failed: 'It didn’t go through. We’ll keep trying for a day.',
        };
  }
);
