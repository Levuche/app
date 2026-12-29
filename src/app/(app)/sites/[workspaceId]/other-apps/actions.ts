'use server';

import { revalidatePath } from 'next/cache';
import {
  answerWords,
  type CheckBy,
  hostOf,
  isCheckBy,
} from '@/lib/event-checks';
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
  /** What was ticked when it failed, to keep it. */
  events?: string[];
  checkBy?: CheckBy;
  said?: string;
  /** Why, or what's next: a second line. */
  detail?: string;
  failed?: string;
  /** Which part of the form to fix, where it's one. */
  fix?: 'url' | 'events';
  /** A new secret, the one time it's shown. */
  made?: { secret: string; url: string; checkBy: CheckBy; first: boolean };
}

const NOT_THERE =
  'That address isn’t on this page any more. Reload to see what is.';
const OFF = 'Sending events to other apps isn’t on yet.';

const guard = {
  workspace: fromForm,
  refused: (failed: string, _: AppsState, form: FormData): AppsState => ({
    ...typedIn(form),
    failed,
  }),
};

const checkOf = (form: FormData): CheckBy => {
  const value = form.get('check');
  return isCheckBy(value) ? value : 'secret';
};

/** What the form had in it, so a refusal never makes someone start over. */
function typedIn(form: FormData): AppsState {
  return {
    url: String(form.get('url') ?? '').slice(0, 2000),
    events: pickedEvents(form.getAll('event')),
    checkBy: checkOf(form),
  };
}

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
    const typed = typedIn(form);
    const at = await addressesOf(access);
    if (!at) return { ...typed, failed: OFF };
    const url = cleanSendUrl(typed.url);
    if (!url)
      return {
        ...typed,
        fix: 'url',
        failed:
          'That address can’t be used. Copy the whole address from the other app: it starts with https://.',
      };
    const events = pickedEvents(form.getAll('event'));
    if (!events.length)
      return {
        ...typed,
        fix: 'events',
        failed: 'Choose at least one event to send.',
      };
    const checkBy = checkOf(form);
    const added = await at.addresses.add(
      url,
      events,
      access.userId,
      undefined,
      checkBy
    );
    if (added === 'there')
      return {
        ...typed,
        fix: 'url',
        failed: 'This page already sends events there. Change it above.',
      };
    if (added === 'too-many')
      return {
        ...typed,
        failed: `A page can send to ${MAX_ADDRESSES} addresses. Remove one first.`,
      };
    redraw(access);
    return {
      url: '',
      said: `${hostOf(url)} is added`,
      detail: 'Send a test to see it arrive.',
      made: { secret: added.secret, url, checkBy, first: true },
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
        events,
        fix: 'events',
        failed: 'Choose at least one event, or remove the address.',
      };
    if (!(await at.addresses.setEvents(idOf(form), events)))
      return { url: '', failed: NOT_THERE };
    redraw(access);
    return { url: '', said: 'Saved', detail: 'It counts from now on.' };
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
    const host = hostOf(there.url);
    return run.sent
      ? {
          url: '',
          said: `It works: ${host} took the test.`,
          // Taking it isn't checking it, which only a wrong secret shows.
          detail: 'Look for an event named “test” there.',
        }
      : {
          url: '',
          failed: answerWords(await at.addresses.answerTo(send), {
            ...there,
            host,
          }).fix,
        };
  }
);

/**
 * Makes a new secret, and how the other app checks it; the one before stops
 * at once.
 */
export const newAppSecret = siteAction(
  'sendEvents',
  guard,
  async (access: Site, _: AppsState, form: FormData): Promise<AppsState> => {
    const at = await addressesOf(access);
    if (!at) return { url: '', failed: OFF };
    const checkBy = checkOf(form);
    const made = await at.addresses.newSecret(idOf(form), checkBy);
    if (!made) return { url: '', failed: NOT_THERE };
    redraw(access);
    return {
      url: '',
      said: 'New secret made',
      detail: 'The old one no longer works.',
      made: { ...made, checkBy, first: false },
    };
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
    return {
      url: '',
      said: 'Started again',
      detail: 'New events go there from now on.',
    };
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
    const gone = await addresses.remove(idOf(form));
    redraw(access);
    return {
      url: '',
      said: 'Address removed',
      detail: gone ? 'Nothing more is sent there.' : 'It was already gone.',
    };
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
      ? { url: '', said: 'Sent', detail: 'The other app took it this time.' }
      : {
          url: '',
          failed: 'It didn’t go through. We’ll keep trying for a day.',
        };
  }
);
