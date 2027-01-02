/*
 * How big a lesson's file may be, and how much video one page may keep and
 * show: the one place for these numbers. A page's own, where the team gave
 * it others, are in course_limits (video-use.ts). A client file may import
 * this one.
 */
import type { MediaKind } from './words.ts';

const MB = 1_000_000;
const GB = 1000 * MB;

/** The biggest file of each kind. All but video fit in one PUT to R2. */
export const MAX_BYTES: Readonly<Record<MediaKind, number>> = {
  video: 10 * GB,
  audio: 2 * GB,
  pdf: 500 * MB,
  file: 500 * MB,
  picture: 20 * MB,
};
export const MAX_VIDEO_SECONDS = 3 * 60 * 60;
/** The longest side of a picture, in pixels. */
export const MAX_PICTURE_SIDE = 10_000;
/** Captions as VTT or SRT, and a transcript, in bytes. */
export const MAX_TEXT_BYTES = 500_000;

/** For `<input accept>`. The bytes decide, not this. */
export const ACCEPT: Readonly<Record<MediaKind, string>> = {
  video: 'video/*,.mkv,.mov,.mp4,.m4v,.webm,.avi',
  audio: '.mp3,.m4a,.wav,.ogg,.flac,audio/mpeg,audio/mp4,audio/wav',
  pdf: '.pdf,application/pdf',
  file: '',
  picture: 'image/jpeg,image/png,image/webp',
};

/** Uploads one page may start in an hour: a big folder, not a loop. */
export const UPLOADS_PER_HOUR = 300;

/** What one page may use. */
export interface VideoLimits {
  /** Minutes of video kept. */
  storedMinutes: number;
  /** Minutes its learners watch in 12 months. */
  watchedMinutes: number;
  /** Bytes of everything that isn't video. */
  fileBytes: number;
}
export const PAGE_LIMITS: VideoLimits = {
  storedMinutes: 10 * 60,
  watchedMinutes: 50_000,
  fileBytes: 50 * GB,
};
/** From here on the page's owner and admins are told. */
export const NEAR_PERCENT = 80;

/** How long a file nothing shows is kept. */
export const UNUSED_DAYS = 30;
/** How long an upload that never came whole is waited for. */
export const ARRIVE_HOURS = 26;

/** The team is told when the month's video passes these, in dollars. */
export const COST_ALARMS = [100, 500] as const;
/**
 * The video host's public prices for what we use (basic quality, 1080p), in
 * dollars a minute, without its volume steps or credits: the real bill is
 * the same or lower. Looked up in December 2026.
 */
export const VIDEO_PRICES = {
  storedMinute: 0.003,
  watchedMinute: 0.001,
  freeWatchedMinutes: 100_000,
};
