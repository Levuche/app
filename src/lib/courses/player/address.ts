/*
 * Where the player stands, and the address a lesson's page puts in its frame
 * (docs/COURSES.md, "The player"). Plain functions: the app and the sites
 * Worker both make addresses.
 */
import { courseKeys } from '../keys.ts';
import type { SellingEnv } from '../../selling/switches.ts';
import { type Pass, seal, THEMES } from './pass.ts';

/** The player's own part of levuche.page, kept from creators (handle.ts). */
export const PLAYER_NAME = 'play';

/** How long an address opens the player. A page left open asks no more. */
export const ADDRESS_MINUTES = 60;

/** For the frame's `allow`: nothing else is asked of the browser. */
export const PLAYER_ALLOW = 'fullscreen; picture-in-picture';
/** Pixels for a sound's frame: its name, the controls and a line of captions. */
export const PLAYER_SOUND_HEIGHT = 150;

/**
 * The player's own address, no slash at the end: play.levuche.page, or
 * under the one host that serves all of dev. `origin` is that host's with its
 * scheme, which a browser test's is plain http.
 */
export function playerBase(config: {
  SITES_DOMAIN?: string;
  SITES_PATH_HOST?: string;
  origin?: string;
}): string {
  const host = config.SITES_PATH_HOST?.trim().toLowerCase();
  if (config.origin && (host || !config.SITES_DOMAIN))
    return `${config.origin.replace(/\/+$/, '')}/${PLAYER_NAME}`;
  return host
    ? `https://${host}/${PLAYER_NAME}`
    : `https://${PLAYER_NAME}.${config.SITES_DOMAIN || 'levuche.page'}`;
}

/** The player's address as the app knows it (preview-link.ts has the same). */
export const appPlayerBase = () =>
  playerBase({
    origin: process.env.NEXT_PUBLIC_SITES_ORIGIN?.trim() || undefined,
    SITES_PATH_HOST: process.env.NEXT_PUBLIC_SITES_PATH_HOST,
  });

/**
 * The player's address, for the request a site's Worker answers: its own
 * scheme on the one host of dev, play.levuche.page everywhere else, a
 * creator's own domain included.
 */
export const sitePlayerBase = (
  env: { SITES_DOMAIN?: string; SITES_PATH_HOST?: string },
  url: URL
) =>
  playerBase({
    SITES_DOMAIN: env.SITES_DOMAIN || 'levuche.page',
    SITES_PATH_HOST: env.SITES_PATH_HOST,
    origin: url.origin,
  });

/** What a page says of a film. What's left out is nothing special. */
export type PlayerInput = Pick<Pass, 'who' | 'siteId' | 'media'> &
  Partial<Omit<Pass, 'who' | 'siteId' | 'media'>>;

/** A path of the same page, never another site's address. */
const isPath = (path: string) =>
  /^\/(?![/\\])[\w\-./~%]*$/.test(path) && path.length <= 300;

/**
 * The address for the frame of one film. Ask who may open the lesson first
 * (`itemOpen`, `mayPreview`, or the team's role); the player asks again each
 * time. Null while the Worker has no COURSE_SECRET_1: then no film plays.
 */
export async function playerAddress(
  env: SellingEnv,
  base: string,
  input: PlayerInput,
  now: Date = new Date()
): Promise<string | null> {
  const keys = courseKeys(env);
  if (!keys) return null;
  const { next, accent, theme } = input;
  const pass: Pass = {
    who: input.who,
    siteId: input.siteId,
    media: input.media,
    course: input.course ?? null,
    item: input.item ?? null,
    version: input.version ?? null,
    sound: input.sound === true,
    title: (input.title ?? '').slice(0, 200),
    next:
      next && isPath(next.path)
        ? { title: next.title.slice(0, 200), path: next.path }
        : null,
    accent:
      accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : null,
    theme: theme && THEMES.includes(theme) ? theme : 'auto',
    language: input.language?.slice(0, 20) ?? null,
  };
  return `${base}/v/${await seal(keys, 'open', pass, {
    now,
    seconds: ADDRESS_MINUTES * 60,
  })}`;
}
