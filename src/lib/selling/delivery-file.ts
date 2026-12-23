/**
 * The one file a creator delivers for custom work (#395): which kinds and
 * how big. Buyers always save it, never open it on the page (the Worker
 * sends it as an attachment of no type), and it's still held to kinds
 * people send each other, so nothing that runs. No imports but the app's
 * upload limit, so the form, the route and node's test runner share it.
 */
import { MAX_CLIP_BYTES } from '../clips.ts';
import { MAX_PICTURE_BYTES } from '../pictures.ts';

/** The app's own upload limit: anything bigger goes as a link. */
export const DELIVERY_MAX_BYTES = Math.max(MAX_PICTURE_BYTES, MAX_CLIP_BYTES);

/** The kinds, by the name's ending, with the type kept beside the file. */
export const DELIVERY_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  zip: 'application/zip',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/** For the file box: ".pdf,.jpg…". */
export const DELIVERY_ACCEPT = Object.keys(DELIVERY_TYPES)
  .map((one) => `.${one}`)
  .join(',');

/** As people read them. */
export const DELIVERY_KINDS =
  'a PDF, picture, sound, video, ZIP, text, Word, Excel or PowerPoint file';

/**
 * A file's name as kept: its last part, no control or path characters, cut
 * with its ending in place; null when it isn't a kind that can be sent.
 */
export function deliveryNameOf(
  given: string
): { name: string; type: string } | null {
  const base = (given.split(/[\\/]/).pop() ?? '')
    .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  const dot = base.lastIndexOf('.');
  const ending = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (!Object.hasOwn(DELIVERY_TYPES, ending)) return null;
  const stem = [...base.slice(0, dot)].slice(0, 100).join('').trim() || 'file';
  return { name: `${stem}.${ending}`, type: DELIVERY_TYPES[ending] };
}
