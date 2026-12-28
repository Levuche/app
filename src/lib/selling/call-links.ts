/*
 * The creator's calendar and meeting links for calls (#265): Buildbase
 * reads busy times from the calendar they connect, writes booked calls to
 * it and makes each call's link. This file reads its answer
 * (workspaces.calendarSync, SellerCalendarSyncView) for the Bookings screen
 * and for the publish check, which asks whether a call with no link of its
 * own still gets one.
 *
 * Plain data and functions with no imports, for the app and node's tests.
 */

export const CALENDARS = ['google', 'microsoft'] as const;
export type CallCalendar = (typeof CALENDARS)[number];
export type CallProvider = CallCalendar | 'zoom';

/** How a booked call gets its link. `none` leaves it to the call itself. */
export const MEETINGS = [
  'none',
  'link',
  'google_meet',
  'microsoft_teams',
  'zoom',
] as const;
export type Meeting = (typeof MEETINGS)[number];

/** The connection a new link for each call is made with. */
export const MEETING_NEEDS: Readonly<Record<Meeting, CallProvider | null>> = {
  none: null,
  link: null,
  google_meet: 'google',
  microsoft_teams: 'microsoft',
  zoom: 'zoom',
};

export interface CallSetup {
  /** What Levuche offers to connect now. */
  available: Readonly<Record<CallProvider, boolean>>;
  /** Connected and working. */
  active: readonly CallProvider[];
  meeting: { provider: Meeting; linkUrl: string | null };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isProvider = (value: unknown): value is CallProvider =>
  value === 'google' || value === 'microsoft' || value === 'zoom';

/** Buildbase's answer as the app uses it, or null when it isn't one. */
export function readCallSetup(body: unknown): CallSetup | null {
  if (
    !isRecord(body) ||
    !isRecord(body.available) ||
    !Array.isArray(body.connections) ||
    !isRecord(body.meeting)
  )
    return null;
  const { available, connections, meeting } = body;
  if (!(MEETINGS as readonly unknown[]).includes(meeting.provider)) return null;
  return {
    available: {
      google: available.google === true,
      microsoft: available.microsoft === true,
      zoom: available.zoom === true,
    },
    active: connections
      .filter(isRecord)
      .filter((one) => one.status === 'active')
      .map((one) => one.provider)
      .filter(isProvider),
    meeting: {
      provider: meeting.provider as Meeting,
      linkUrl:
        typeof meeting.linkUrl === 'string' && meeting.linkUrl.trim()
          ? meeting.linkUrl
          : null,
    },
  };
}

/** Whether a new link for each call can be made this way now. */
export function canMake(
  setup: Pick<CallSetup, 'available' | 'active'>,
  meeting: Meeting
): boolean {
  const needs = MEETING_NEEDS[meeting];
  return !needs || (setup.available[needs] && setup.active.includes(needs));
}

/**
 * Whether every booked call gets a link from this setup: the creator's one
 * link, which also stands in when a new one can't be made, or a new link
 * from an account that is connected and working.
 */
export function givesLink({ available, active, meeting }: CallSetup): boolean {
  if (meeting.provider === 'none') return false;
  return (
    meeting.linkUrl !== null ||
    (meeting.provider !== 'link' &&
      canMake({ available, active }, meeting.provider))
  );
}

/** What the creator's calendar or meeting account answered, off the address. */
export type ConnectAnswer = 'connected' | 'denied' | 'failed';
