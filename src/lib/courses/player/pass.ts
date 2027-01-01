/*
 * The sealed passes of the lesson player (docs/COURSES.md, "The player"): who
 * looks at which film of which lesson, on which page, and until when. They
 * travel in addresses, so nobody can read or change one without the Worker's
 * secret, and one made for one thing opens no other (`use`).
 */
import { type CourseKey, keyFor } from '../keys.ts';

export type Watcher =
  | { t: 'learner'; enrolment: string }
  /** The creator's own look, from the app. */
  | { t: 'team' }
  /** Anyone, at a free lesson. */
  | { t: 'preview' };

export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** What an address of the player says. */
export interface Pass {
  who: Watcher;
  siteId: string;
  /** course_media.id */
  media: string;
  /** All three, but for the team's look at a file on its own. */
  course: string | null;
  item: string | null;
  /** The published version the lesson's page shows. */
  version: string | null;
  /** A sound file, for the words of a page that can't show it. */
  sound: boolean;
  /** The film's name, for its controls; else its lesson's. */
  title: string;
  /** The next lesson, offered at the end: a path on the creator's page. */
  next: { title: string; path: string } | null;
  /** The page's own colour, as #rrggbb, and whether the page is dark. */
  accent: string | null;
  theme: Theme;
  /** Which captions to offer first. */
  language: string | null;
}

/**
 * What each pass opens:
 * - `open`: the player's page, soon after the lesson's page made it.
 * - `play`: what that page says and asks while it's open.
 * - `words`: one file of captions. `sound`: one sound file.
 */
export type PassUse = 'open' | 'play' | 'words' | 'sound';

interface Sealed<T> {
  /** Made and ending, in seconds. */
  m: number;
  e: number;
  d: T;
}
export type Opened<T> =
  | { ok: true; data: T; madeAt: Date; ends: Date }
  /** `old` still says whose it was, for a page that offers a way back. */
  | { ok: false; why: 'old'; data: T }
  | { ok: false; why: 'wrong' };

const IV = 12;
/** Longer than any we make. */
const MAX_LENGTH = 6000;
const encode = (text: string) => new TextEncoder().encode(text);

const toText = (data: Uint8Array) =>
  btoa(Array.from(data, (one) => String.fromCharCode(one)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromText = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (one) =>
    one.codePointAt(0)!
  );

export async function seal<T>(
  [key]: readonly CourseKey[],
  use: PassUse,
  data: T,
  { now, seconds }: { now: Date; seconds: number }
): Promise<string> {
  const made = Math.floor(now.getTime() / 1000);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encode(use) },
      await keyFor(key, 'pass'),
      encode(
        JSON.stringify({ m: made, e: made + seconds, d: data } as Sealed<T>)
      )
    )
  );
  const all = new Uint8Array(IV + sealed.length);
  all.set(iv);
  all.set(sealed, IV);
  return `${key.version}${toText(all)}`;
}

/** What is in a pass. Anything not made here, for this use, is `wrong`. */
export async function unseal<T>(
  keys: readonly CourseKey[],
  use: PassUse,
  text: unknown,
  now: Date
): Promise<Opened<T>> {
  const wrong = { ok: false, why: 'wrong' } as const;
  if (typeof text !== 'string' || text.length > MAX_LENGTH) return wrong;
  const [, version, body] = /^(\d)([\w-]{40,})$/.exec(text) ?? [];
  const key = keys.find((one) => `${one.version}` === version);
  if (!key || !body) return wrong;
  try {
    const all = fromText(body);
    const { m, e, d } = JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: all.slice(0, IV),
            additionalData: encode(use),
          },
          await keyFor(key, 'pass'),
          all.slice(IV)
        )
      )
    ) as Sealed<T>;
    return e * 1000 > now.getTime()
      ? {
          ok: true,
          data: d,
          madeAt: new Date(m * 1000),
          ends: new Date(e * 1000),
        }
      : { ok: false, why: 'old', data: d };
  } catch {
    return wrong;
  }
}
