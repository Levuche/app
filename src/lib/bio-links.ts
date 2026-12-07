/*
 * Links for your bios (#462): the page's address with tracking tags for
 * each place a creator pastes it, so page stats can tell Instagram's bio
 * from TikTok's even where the app sends no referrer. Tags are cleaned
 * with the same rules page stats read them with (cleanTag), so what's
 * copied is what Stats shows.
 */
import { cleanTag } from './clean-tag.ts';

export interface BioPlace {
  id: string;
  /** What the row is called in Settings. */
  name: string;
  source: string;
  medium: string;
}

/** The places most creators paste their link, in the order Settings lists them. */
export const BIO_PLACES: readonly BioPlace[] = [
  {
    id: 'instagram',
    name: 'Instagram bio',
    source: 'instagram',
    medium: 'bio',
  },
  { id: 'tiktok', name: 'TikTok bio', source: 'tiktok', medium: 'bio' },
  { id: 'youtube', name: 'YouTube channel', source: 'youtube', medium: 'bio' },
  { id: 'threads', name: 'Threads bio', source: 'threads', medium: 'bio' },
  { id: 'x', name: 'X (Twitter) bio', source: 'x', medium: 'bio' },
  {
    id: 'linkedin',
    name: 'LinkedIn profile',
    source: 'linkedin',
    medium: 'bio',
  },
  { id: 'facebook', name: 'Facebook page', source: 'facebook', medium: 'bio' },
  {
    id: 'email',
    name: 'Email signature',
    source: 'email_signature',
    medium: 'email',
  },
  { id: 'print', name: 'Printed QR code', source: 'qr', medium: 'print' },
];

export interface BioTags {
  source: string;
  medium: string;
  campaign?: string;
}

/** A tag as it goes in an address: cleaned, spaces as _, never an id. */
export function bioTag(value: string | undefined): string {
  const cleaned = cleanTag(value);
  return cleaned === '(id)' ? '' : cleaned.replace(/ /g, '_');
}

/**
 * The address with its tags, as copied: `https://<address>/?utm_source=…
 * &utm_medium=…[&utm_campaign=…]`. Empty tags are left out.
 */
export function bioAddress(address: string, tags: BioTags): string {
  const url = new URL(
    /^https?:\/\//i.test(address) ? address : `https://${address}`
  );
  const parts: [string, string][] = [
    ['utm_source', bioTag(tags.source)],
    ['utm_medium', bioTag(tags.medium)],
    ['utm_campaign', bioTag(tags.campaign)],
  ];
  for (const [key, value] of parts) if (value) url.searchParams.set(key, value);
  return url.href;
}

/** What a typed tag needs fixing, or '' when it is fine as typed. */
export function bioTagProblem(value: string): string {
  if (!value.trim()) return '';
  if (cleanTag(value) === '(id)')
    return 'Looks like an email address or an id. Use a word, such as spring.';
  return '';
}
