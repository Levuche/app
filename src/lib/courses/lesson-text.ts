/*
 * The words of a video or a sound file, from our own copy: captions for the
 * player, and the transcript a lesson's page shows under it. Ask who may
 * open the lesson first.
 */
import { readCues, transcriptOf } from './captions.ts';
import type { CourseBucket } from './file-check.ts';
import type { Track } from './media-store.ts';

/** A track's file, or null when it's gone: captions as VTT, or plain text. */
export async function trackText(
  bucket: Pick<CourseBucket, 'get'>,
  track: Pick<Track, 'storeKey'>
): Promise<string | null> {
  const file = await bucket.get(track.storeKey);
  return file?.body ? new Response(file.body).text() : null;
}

/** The first of these that is in `language`, or else in any. */
const nearest = (tracks: readonly Track[], language: string) =>
  tracks.find((one) => one.language === language) ??
  tracks.find((one) => one.language.split('-')[0] === language.split('-')[0]) ??
  tracks.find((one) => one.isDefault) ??
  tracks[0];

/**
 * What is said, to read: the transcript the creator typed, or one made of
 * the captions. `unchecked`: a computer wrote it and nobody has read it yet,
 * which the page says. Null when there are no words.
 */
export async function lessonTranscript(
  bucket: Pick<CourseBucket, 'get'>,
  tracks: readonly Track[],
  language: string
): Promise<{ text: string; language: string; unchecked: boolean } | null> {
  const typed = tracks.filter((one) => one.kind === 'transcript');
  const captions = tracks.filter((one) => one.kind === 'captions');
  const track = nearest(typed.length ? typed : captions, language);
  const file = track && (await trackText(bucket, track));
  if (!file) return null;
  const text =
    track.kind === 'transcript' ? file : transcriptOf(readCues(file) ?? []);
  return text
    ? {
        text,
        language: track.language,
        unchecked: track.source === 'automatic' && track.checkedAt === null,
      }
    : null;
}
