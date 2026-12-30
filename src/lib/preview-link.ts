/*
 * Preview links: the draft as visitors would see it, at
 * <sites address>/preview/<handle>/<code>, drawn by the sites Worker
 * (sites/src/preview.ts) for anyone with the link until it ends. A link
 * works for a day, or a week for showing a client; a new one ends the one
 * before. Plain functions only: the Worker, the app and the tests share
 * them.
 */

import { siteAddress } from './handle.ts';

/** How long a new link works, in days: a day, or a week for a client. */
export const PREVIEW_DAYS = [1, 7] as const;
export type PreviewDays = (typeof PREVIEW_DAYS)[number];

export const DAY_MS = 24 * 60 * 60 * 1000;

/** A preview link as the database keeps it; times are ISO strings. */
export interface PreviewLink {
  code: string;
  madeAt: string;
  endsAt: string;
}

/** Whether `value` names a length a link can be made for. */
export const isPreviewDays = (value: unknown): value is PreviewDays =>
  PREVIEW_DAYS.includes(Number(value) as PreviewDays);

/** 32 characters, 0-9 and a-z: about 160 bits, never guessed. */
export function newPreviewCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** Whether `code` could be a preview link's code, before any read. */
export const isPreviewCode = (code: string) => /^[0-9a-z]{32}$/.test(code);

/** The path part of a preview link, on either host. */
export const previewPath = (handle: string, code: string) =>
  `/preview/${encodeURIComponent(handle)}/${code}`;

/**
 * Where preview links open, no slash at the end. The host comes from the
 * environment, so production and dev share one code path: levuche.page on
 * production, the dev Worker's host (NEXT_PUBLIC_SITES_PATH_HOST,
 * sites-dev.levuche.com) on dev. NEXT_PUBLIC_SITES_ORIGIN, with a scheme,
 * wins over both; the browser tests set it to their local Worker. The app's
 * security policy (next.config.ts) lets the Preview button's form go on to
 * it: browsers check where a form's answer redirects to as well.
 */
export function previewOrigin() {
  const origin = process.env.NEXT_PUBLIC_SITES_ORIGIN?.trim().replace(
    /\/+$/,
    ''
  );
  const host = process.env.NEXT_PUBLIC_SITES_PATH_HOST?.trim().toLowerCase();
  return origin || `https://${host || 'levuche.page'}`;
}

/** A preview link's full address. */
export const previewAddress = (handle: string, code: string) =>
  `${previewOrigin()}${previewPath(handle, code)}`;

/**
 * How long is left, in words for the badge and Settings: "23 hours",
 * "6 days", "less than an hour". Rounded down, so it never says more
 * than is left.
 */
export function timeLeft(endsAt: string, now = new Date()) {
  const ms = Date.parse(endsAt) - now.getTime();
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 1) return 'less than an hour';
  if (hours < 48) return hours === 1 ? '1 hour' : `${hours} hours`;
  return `${Math.floor(hours / 24)} days`;
}

/**
 * A page's own address on the sites Worker, no slash at the end: on
 * NEXT_PUBLIC_SITES_ORIGIN's Worker in the browser tests, as previewOrigin.
 */
export function sitesAddress(handle: string) {
  const origin = process.env.NEXT_PUBLIC_SITES_ORIGIN?.trim().replace(
    /\/+$/,
    ''
  );
  return origin ? `${origin}/${handle}` : `https://${siteAddress(handle)}`;
}
