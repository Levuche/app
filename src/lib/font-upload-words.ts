/*
 * What the editor shows when a font upload (app#1144) can't go on. The
 * routes answer these words, so the editor and the routes stay in step.
 */
import type { FontUploadReason } from './font-uploads.ts';
import {
  CONTACT_URL,
  FONT_UPLOADS_PER_HOUR,
  MAX_FONT_BYTES,
  MAX_FONT_UPLOAD_BYTES,
  MAX_SITE_FONT_FAMILIES,
  MAX_SITE_FONTS,
} from './fonts.ts';
import { megabytes, SITE_STORAGE_BYTES } from './pictures.ts';

/** Why an upload couldn't start. */
export const FONT_START_WORDS = {
  empty: 'This file is empty. Choose the font file again.',
  'too-big': `This font is too big. Use one under ${megabytes(MAX_FONT_UPLOAD_BYTES)}.`,
  'bad-name':
    'This name can’t be used for a font. Type one of up to 40 letters, numbers, spaces or hyphens, or leave it empty to use the name in the file.',
  busy: `Your page has had ${FONT_UPLOADS_PER_HOUR} font uploads in the last hour. Try again in a while, or ask us for more at ${CONTACT_URL}.`,
  full: `Your page’s ${megabytes(SITE_STORAGE_BYTES)} of pictures and fonts is full. Take out what you don’t use and publish, then try again.`,
} as const;

/** Why a sent font wasn't kept. */
export const FONT_REFUSED_WORDS: Record<FontUploadReason, string> = {
  expired: 'This upload took too long. Try again.',
  'too-big': 'This font is bigger than it said it would be. Try again.',
  'needs-woff2': `This font is too big to use as it is. Use one under ${megabytes(MAX_FONT_BYTES)}, such as a web version of the same font.`,
  'too-big-to-keep': `Even made smaller, this font is over ${megabytes(MAX_FONT_BYTES)}. Try a file with fewer weights or letters in it.`,
  'wrong-type':
    'That isn’t a font file we can use. Try the file you downloaded with your font.',
  broken:
    'This font file is damaged and can’t be read. Try another copy of it.',
  restricted:
    'This font’s maker doesn’t let it be used on web pages, so it can’t be added. Ask them for a web licence, or pick another font.',
  'too-many': `Your page has ${MAX_SITE_FONTS} font files. Remove fonts you don’t use and publish, then try again.`,
  'too-many-families': `Your page has ${MAX_SITE_FONT_FAMILIES} font families. Remove fonts you don’t use and publish, or ask us for more at ${CONTACT_URL}.`,
  full: FONT_START_WORDS.full,
  'no-name':
    'This font doesn’t give a name that can be used. Type one of up to 40 letters, numbers, spaces or hyphens.',
};
