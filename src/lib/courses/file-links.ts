/*
 * Links to lessons' files: signed, for one file and a few minutes, straight
 * from the private bucket. Whoever makes one asks first who it's for: a
 * learner through `itemOpen` and `mediaReady`, the team through its role.
 */
import { presignR2Get, type R2Signer } from '../r2-presign.ts';
import { downloadAs } from '../selling/service-progress.ts';
import { courseFileKey, type Media, mediaReady } from './media-store.ts';

/** Long enough to start a download or a sound file of two hours. */
export const LINK_MINUTES = 15;
export const SOUND_LINK_MINUTES = 6 * 60;

/** Shown in the page itself; everything else is only ever saved. */
const SHOWN: ReadonlySet<string> = new Set([
  ...['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  ...['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/ogg'],
  'audio/flac',
]);

/** How a file is answered, by what its bytes said it is. */
export function answerOf(
  media: Pick<Media, 'kind' | 'mime' | 'fileName'>,
  save = false
): { type: string; disposition: string } {
  const disposition = downloadAs(media.fileName);
  const shown =
    !save &&
    media.kind !== 'file' &&
    media.mime !== null &&
    SHOWN.has(media.mime);
  return shown
    ? {
        type: media.mime!,
        disposition: disposition.replace(/^attachment/, 'inline'),
      }
    : {
        type:
          media.mime !== null && SHOWN.has(media.mime)
            ? media.mime
            : 'application/octet-stream',
        disposition,
      };
}

/**
 * A link to a file, or null while it can't be opened by anyone: not here
 * yet, not checked yet, or a video, which its host shows (`watch`).
 */
export async function fileLink(
  signer: R2Signer,
  media: Media,
  { save = false }: { save?: boolean } = {}
): Promise<string | null> {
  if (media.store !== 'r2' || !mediaReady(media)) return null;
  const minutes = media.kind === 'audio' ? SOUND_LINK_MINUTES : LINK_MINUTES;
  return presignR2Get(
    signer,
    courseFileKey(media.id),
    minutes * 60,
    answerOf(media, save)
  );
}
