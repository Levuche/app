/*
 * The one door from the course screens to files in lessons (uploads, their
 * state, captions), which part 7 builds on a branch of its own.
 *
 * STAND-IN: until both branches are one, nothing can be uploaded here and
 * each call says so. To join them, delete everything under the line below and
 * put these in its place; nothing else in the screens changes:
 *
 *   export type { MediaRefused, MediaStatus, MediaView, TrackView }
 *     from '@/lib/courses/media-view';
 *   export { askAgain, listMedia, mediaStatus, stillOnItsWay, uploadMedia }
 *     from '@/lib/courses/media-upload';
 *   export { ACCEPT, MAX_BYTES } from '@/lib/courses/media-limits';
 *   export { saveCaptions }
 *     from '@/app/(app)/sites/[workspaceId]/courses/media-actions';
 */
import { COURSE_WORDS } from '../../courses-copy.ts';
import type { MediaKind } from '../words.ts';

/* ------------------------------------------------------------------ */

export type MediaStatus =
  'uploading' | 'processing' | 'checking' | 'ready' | 'failed' | 'blocked';
export interface TrackView {
  id: string;
  kind: 'captions' | 'transcript';
  language: string;
  source: 'automatic' | 'uploaded' | 'edited';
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
  /** One plain sentence for the creator, always there. */
  words: string;
  createdAt: string;
  tracks: TrackView[];
}
export interface MediaRefused {
  ok: false;
  reason: string;
  words: string;
}

const NOT_YET: MediaRefused = {
  ok: false,
  reason: 'not-set-up',
  words: COURSE_WORDS.uploads.notYet,
};
type Uploaded = { ok: true; media: MediaView } | MediaRefused;

export async function uploadMedia(
  workspaceId: string,
  file: File,
  options: {
    kind: MediaKind;
    language?: string;
    onProgress?: (sent: number, all: number) => void;
    signal?: AbortSignal;
  }
): Promise<Uploaded> {
  void [workspaceId, file, options];
  return NOT_YET;
}
export async function mediaStatus(
  workspaceId: string,
  ids: string[]
): Promise<MediaView[]> {
  void [workspaceId, ids];
  return [];
}
export async function listMedia(
  workspaceId: string,
  options?: { kind?: MediaKind; before?: string }
): Promise<MediaView[]> {
  void [workspaceId, options];
  return [];
}
export const stillOnItsWay = (media: MediaView): boolean =>
  media.status === 'uploading' ||
  media.status === 'processing' ||
  media.status === 'checking';
export async function askAgain(
  workspaceId: string,
  id: string
): Promise<Uploaded> {
  void [workspaceId, id];
  return NOT_YET;
}
export async function saveCaptions(
  workspaceId: string,
  id: string,
  captions: { language: string; text: string; trackId?: string }
): Promise<{ ok: true; track: TrackView } | MediaRefused> {
  void [workspaceId, id, captions];
  return NOT_YET;
}

const MB = 1024 * 1024;
export const MAX_BYTES: Record<MediaKind, number> = {
  video: 10 * 1024 * MB,
  audio: 2 * 1024 * MB,
  pdf: 500 * MB,
  file: 500 * MB,
  picture: 20 * MB,
};
export const ACCEPT: Record<MediaKind, string> = {
  video: 'video/*',
  audio: 'audio/*',
  pdf: 'application/pdf',
  file: '*/*',
  picture: 'image/*',
};
