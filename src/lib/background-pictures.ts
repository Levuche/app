/*
 * Ready pictures a creator can put behind their page (#3), drawn by
 * scripts/backgrounds.py: soft colours, dunes, paper and a night sky, all
 * our own. Each is public/backgrounds/<id>.webp, 2000 × 1250, with a small
 * copy for the Design tab in public/backgrounds/small/. A page keeps the
 * picture's full address on the app, like a picture a creator uploads, and
 * draws it under a layer of the page colour (design.ts, withPagePicture).
 *
 * A picture that changes needs a new id: browsers keep the old file.
 */
import { appUrl } from './site.ts';

export const BACKGROUND_PICTURES = [
  { id: 'dusk', label: 'Dusk' },
  { id: 'sea-glass', label: 'Sea glass' },
  { id: 'peach', label: 'Peach' },
  { id: 'lilac', label: 'Lilac' },
  { id: 'meadow', label: 'Meadow' },
  { id: 'dunes', label: 'Dunes' },
  { id: 'paper', label: 'Paper' },
  { id: 'ember', label: 'Ember' },
  { id: 'night', label: 'Night sky' },
] as const;
export type BackgroundPictureId = (typeof BACKGROUND_PICTURES)[number]['id'];

const BASE = `${appUrl}/backgrounds/`;

/** The address a page keeps for a ready picture. */
export const backgroundPictureAddress = (id: BackgroundPictureId) =>
  `${BASE}${id}.webp`;

/** The small copy the Design tab shows, on the app itself. */
export const backgroundPictureSmall = (id: BackgroundPictureId) =>
  `/backgrounds/small/${id}.webp`;

/** Which ready picture an address is, if it's one. */
export function backgroundPictureId(
  src: unknown
): BackgroundPictureId | undefined {
  if (typeof src !== 'string' || !src.startsWith(BASE)) return undefined;
  const id = src.slice(BASE.length).replace(/\.webp$/, '');
  return BACKGROUND_PICTURES.find(
    (one) => one.id === id && backgroundPictureAddress(one.id) === src
  )?.id;
}
