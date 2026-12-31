/*
 * A lesson's file as its creator sees it: one status, and one sentence about
 * it. No server code, so a client file may import it.
 */
import type { Media, MediaUse, Track } from './media-store.ts';
import type { MediaKind } from './words.ts';
import { CONTACT_URL } from '../fonts.ts';
import {
  MAX_BYTES,
  MAX_TEXT_BYTES,
  MAX_VIDEO_SECONDS,
  PAGE_LIMITS,
} from './media-limits.ts';

export type MediaStatus =
  'uploading' | 'processing' | 'checking' | 'ready' | 'failed' | 'blocked';

/** Why a file can't be used. In course_media.fail_reason. */
export type FailReason =
  | 'never-arrived'
  | 'wrong-size'
  | 'wrong-type'
  | 'broken'
  | 'too-long'
  | 'video-full'
  | 'host-refused'
  | 'malware'
  | 'check-failed';

/** Why something couldn't be done. */
export type MediaRefusal =
  | 'off'
  | 'not-allowed'
  | 'no-seller'
  | 'gone'
  | 'bad-value'
  | 'in-use'
  | 'not-set-up'
  | 'empty'
  | 'too-big'
  | 'too-long'
  | 'video-full'
  | 'watch-full'
  | 'files-full'
  | 'busy'
  | 'bad-captions'
  | 'captions-too-big'
  | 'not-ready'
  | 'try-again'
  | 'stopped';

export interface TrackView {
  id: string;
  kind: 'captions' | 'transcript';
  language: string;
  source: 'automatic' | 'uploaded' | 'edited';
  /** Somebody read them and says they're right. */
  checked: boolean;
  isDefault: boolean;
}
export interface MediaView {
  id: string;
  kind: MediaKind;
  fileName: string;
  bytes: number | null;
  seconds: number | null;
  width: number | null;
  height: number | null;
  posterSeconds: number | null;
  status: MediaStatus;
  reason: string | null;
  /** One plain sentence for the creator. */
  words: string;
  createdAt: string;
  tracks: TrackView[];
}
export interface MediaRefused {
  ok: false;
  reason: MediaRefusal;
  words: string;
  /** With `in-use`: where it's shown. */
  uses?: MediaUse[];
}

/** How much of something a page uses. */
export interface Use {
  minutes: number;
  limit: number;
  level: 'ok' | 'near' | 'full';
}

/** How the browser sends a file: whole, or in parts that can go on. */
export interface UploadWay {
  how: 'whole' | 'parts';
  url: string;
  partBytes?: number;
}

/** "500 MB" or "10 GB", as computers' own screens count. */
export const sizeWords = (bytes: number) =>
  bytes >= 1e9
    ? `${Math.round(bytes / 1e8) / 10} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;

const KIND_WORDS: Record<MediaKind, string> = {
  video: 'video',
  audio: 'sound file',
  pdf: 'PDF',
  file: 'file',
  picture: 'picture',
};
const HOURS = MAX_VIDEO_SECONDS / 3600;

const FAILED: Record<FailReason, (kind: MediaKind) => string> = {
  'never-arrived': (kind) =>
    `This ${KIND_WORDS[kind]} never arrived whole. Upload it again.`,
  'wrong-size': (kind) =>
    `This ${KIND_WORDS[kind]} changed while it was being sent. Upload it again.`,
  'wrong-type': (kind) =>
    kind === 'audio'
      ? 'This isn’t a sound file we can play. Use an MP3, M4A, WAV, OGG or FLAC file.'
      : kind === 'picture'
        ? 'This isn’t a picture we can show. Use a JPEG, PNG or WebP file.'
        : kind === 'pdf'
          ? 'This isn’t a PDF. Save it as a PDF, or add it as a file.'
          : 'What’s in this file isn’t what its name says. Check it, then upload it again.',
  broken: (kind) =>
    `This ${KIND_WORDS[kind]} is damaged and can’t be read. Try another copy of it.`,
  'too-long': () =>
    `This video is longer than ${HOURS} hours. Cut it into parts, then upload them.`,
  'video-full': () =>
    'There was no room left for this video. Remove videos you don’t use, then upload it again.',
  'host-refused': () =>
    'This video couldn’t be prepared. Try another copy of it, such as an MP4.',
  malware: () =>
    'Something harmful was found in this file, so we deleted it. Check your computer, then upload a clean copy.',
  'check-failed': () =>
    'We couldn’t look inside this file to check that it’s safe. If it has a password, take it off, then upload it again.',
};

const REFUSED: Record<
  Exclude<MediaRefusal, 'too-big'>,
  string | ((kind?: MediaKind) => string)
> = {
  off: 'Courses aren’t on yet.',
  'not-allowed':
    'You can look at this page, but not change it. An admin can make you an editor.',
  'no-seller': 'Start selling first, then add files to your lessons.',
  gone: 'This file isn’t here any more.',
  'bad-value': 'That couldn’t be saved. Check it and try again.',
  'in-use':
    'A lesson still shows this file, or learners may have seen it there. Take it out of the lesson first.',
  'not-set-up': (kind) =>
    kind === 'video'
      ? 'Video isn’t set up yet. You can add everything else.'
      : 'Adding files isn’t set up yet.',
  empty: 'This file is empty. Choose it again.',
  'too-long': FAILED['too-long']('video'),
  'video-full': `Your page has used its ${PAGE_LIMITS.storedMinutes / 60} hours of video. Remove videos you don’t use, or ask us for more at ${CONTACT_URL}.`,
  'watch-full': `Your learners have watched all the video your page has for a year. They can go on watching, but you can’t add more. Ask us for more at ${CONTACT_URL}.`,
  'files-full': `Your page has used its ${sizeWords(PAGE_LIMITS.fileBytes)} for files. Remove files you don’t use, or ask us for more at ${CONTACT_URL}.`,
  busy: 'Your page has had a lot of uploads in the last hour. Try again in a while.',
  'bad-captions':
    'We couldn’t read these captions. Use a VTT or SRT file, saved as UTF-8.',
  'captions-too-big': `This text is too long. Keep it under ${MAX_TEXT_BYTES / 1000} KB.`,
  'not-ready': 'This file isn’t ready yet. Try again in a moment.',
  'try-again': 'That didn’t work just now. Try again in a moment.',
  stopped: 'The upload stopped before it was done. Try again.',
};

export function refusalWords(reason: MediaRefusal, kind?: MediaKind): string {
  if (reason === 'too-big')
    return kind
      ? `This ${KIND_WORDS[kind]} is too big. Use one up to ${sizeWords(MAX_BYTES[kind])}.`
      : 'This file is too big.';
  const words = REFUSED[reason];
  return typeof words === 'function' ? words(kind) : words;
}

/** A refusal with its words. */
export const refuse = (
  reason: MediaRefusal,
  kind?: MediaKind,
  more: Partial<MediaRefused> = {}
): MediaRefused => ({
  ok: false,
  reason,
  words: refusalWords(reason, kind),
  ...more,
});

export function statusOf(
  media: Pick<Media, 'state' | 'check' | 'kind'>
): MediaStatus {
  if (media.check === 'blocked') return 'blocked';
  switch (media.state) {
    case 'waiting':
    case 'uploading':
      return 'uploading';
    case 'processing':
      return 'processing';
    case 'ready':
    case 'replaced':
      return media.check === 'clear' ? 'ready' : 'checking';
    default:
      return 'failed';
  }
}

const isFail = (reason: string | null): reason is FailReason =>
  reason !== null && Object.hasOwn(FAILED, reason);

const wordsOf = (status: MediaStatus, kind: MediaKind, reason: string | null) =>
  ({
    uploading: 'On its way. Keep this page open.',
    processing:
      'Getting your video ready. You can go on working: it can take a few minutes.',
    checking:
      'Being checked for anything harmful. Learners can open it after that.',
    ready: 'Ready.',
    failed: FAILED[isFail(reason) ? reason : 'broken'](kind),
    blocked: FAILED.malware(kind),
  })[status];

const toTrackView = (track: Track): TrackView[] =>
  track.kind === 'captions' || track.kind === 'transcript'
    ? [
        {
          id: track.id,
          kind: track.kind,
          language: track.language,
          source: track.source,
          checked: track.checkedAt !== null,
          isDefault: track.isDefault,
        },
      ]
    : [];

/** A file and its captions, as the editor draws them. No keys, no store. */
export function viewOf(media: Media, tracks: readonly Track[] = []): MediaView {
  const kind = media.kind === 'unknown' ? 'file' : media.kind;
  const status = statusOf(media);
  const bad = status === 'failed' || status === 'blocked';
  return {
    id: media.id,
    kind,
    fileName: media.fileName,
    bytes: media.bytes,
    seconds: media.seconds,
    width: media.width,
    height: media.height,
    posterSeconds: media.posterSeconds,
    status,
    reason: bad ? (media.failReason ?? 'broken') : null,
    words: wordsOf(status, kind, media.failReason),
    createdAt: media.createdAt,
    tracks: tracks
      .filter((track) => track.mediaId === media.id)
      .flatMap(toTrackView),
  };
}

/** Whether it's worth asking again in a few seconds. */
export const stillOnItsWay = (media: Pick<MediaView, 'status'>) =>
  media.status === 'uploading' ||
  media.status === 'processing' ||
  media.status === 'checking';
