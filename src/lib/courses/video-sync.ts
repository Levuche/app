/*
 * Brings one video's row in line with what its host says now. The host's
 * messages, "it's sent" from the browser and the nightly look all end here,
 * and each reads the host again, so a message that comes twice, late or in
 * the wrong order changes nothing it shouldn't.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { automaticLanguage } from './caption-languages.ts';
import { cuesToVtt, readCues } from './captions.ts';
import { newId } from './ids.ts';
import { MAX_VIDEO_SECONDS } from './media-limits.ts';
import type { CourseBucket } from './file-check.ts';
import { courseTrackKey, type Media, mediaJobs } from './media-store.ts';
import type { FailReason } from './media-view.ts';
import { HostDown, type HostVideo, type VideoHost } from './video/host.ts';
import { limitsOf } from './video-use.ts';
import type { MediaState } from './words.ts';

/** In store_key until the host made a video of the upload. */
const UPLOAD = 'upload:';
export const uploadKey = (uploadId: string) => `${UPLOAD}${uploadId}`;
const uploadOf = (key: string) =>
  key.startsWith(UPLOAD) ? key.slice(UPLOAD.length) : null;

const ON_ITS_WAY: readonly MediaState[] = [
  'waiting',
  'uploading',
  'processing',
];
/** The browser rounds, and so does the host. */
const SLACK_SECONDS = 60;

export interface SyncParts {
  db: D1Database;
  bucket: CourseBucket;
  host: VideoHost;
  clock?: () => Date;
}

/** Deletes a video or an upload at its host. Fine when it's gone already. */
export async function removeAtHost(host: VideoHost, storeKey: string) {
  const uploadId = uploadOf(storeKey);
  if (uploadId === null) return host.removeVideo(storeKey);
  await host.cancelUpload(uploadId);
  // It may have become a video that no message told us of.
  const { videoId } = await host.readUpload(uploadId);
  if (videoId) await host.removeVideo(videoId);
}

/** Throws HostDown when the host doesn't answer: ask again later. */
export async function syncVideo(
  { db, bucket, host, clock }: SyncParts,
  media: Media
): Promise<void> {
  if (media.store !== host.name || media.deletedAt) return;
  const jobs = mediaJobs(db, clock);
  const fail = (reason: FailReason, more = {}) =>
    jobs.update(
      media.id,
      { state: 'failed', failReason: reason, ...more },
      ON_ITS_WAY
    );

  let videoId = media.storeKey;
  const uploadId = uploadOf(media.storeKey);
  if (uploadId !== null) {
    const upload = await host.readUpload(uploadId);
    if (upload.state === 'waiting') return;
    if (!upload.videoId) return void (await fail('never-arrived'));
    videoId = upload.videoId;
    await jobs.update(
      media.id,
      { storeKey: videoId, state: 'processing' },
      ON_ITS_WAY
    );
  }
  const video = await host.readVideo(videoId);
  // One that was ready stays: a wrong key would say this of every video.
  if (!video || video.state === 'failed')
    return void (await fail('host-refused'));
  if (video.state === 'preparing')
    return void (await jobs.update(
      media.id,
      { state: 'processing' },
      ON_ITS_WAY
    ));
  if (media.state !== 'ready') {
    // Without a key to play it by, nobody could ever watch it.
    if (!video.playbackKey) return void (await fail('host-refused'));
    const seconds = video.seconds ?? 0;
    const { storedMinutes } = await limitsOf(db, media.siteId);
    const full =
      (await jobs.storedBeside(media)) + seconds >
      storedMinutes * 60 + SLACK_SECONDS;
    if (seconds > MAX_VIDEO_SECONDS + SLACK_SECONDS || full) {
      const failed = await fail(full ? 'video-full' : 'too-long', {
        playbackKey: video.playbackKey,
        seconds,
      });
      if (failed) await dropRefused({ db, host, clock }, media.id, videoId);
      return;
    }
    await jobs.update(
      media.id,
      {
        state: 'ready',
        // The host made a new film of it: nothing of the file itself is left.
        check: 'clear',
        failReason: null,
        seconds,
        width: video.width,
        height: video.height,
        playbackKey: video.playbackKey,
      },
      ON_ITS_WAY
    );
  }
  await keepCaptions({ db, bucket, host, clock }, media, video);
}

/** A video we refused goes from its host; if it can't now, at night. */
export async function dropRefused(
  { db, host, clock }: Pick<SyncParts, 'db' | 'host' | 'clock'>,
  mediaId: string,
  videoId: string
): Promise<boolean> {
  try {
    await host.removeVideo(videoId);
  } catch (error) {
    if (error instanceof HostDown) return false;
    throw error;
  }
  await mediaJobs(db, clock).update(mediaId, { playbackKey: null }, ['failed']);
  return true;
}

/** Copies the captions the host wrote to our own bucket, once. */
async function keepCaptions(
  { db, bucket, host, clock }: SyncParts,
  media: Media,
  video: HostVideo
) {
  const jobs = mediaJobs(db, clock);
  for (const captions of video.captions) {
    if (!video.playbackKey || !automaticLanguage(captions.language)) continue;
    const cues = readCues(
      await host.captionText(video.playbackKey, captions.id)
    );
    // A film with no words has none.
    if (!cues) continue;
    const id = newId();
    const storeKey = courseTrackKey(media.id, id);
    await bucket.put(storeKey, new TextEncoder().encode(cuesToVtt(cues)), {
      httpMetadata: { contentType: 'text/vtt; charset=utf-8' },
    });
    const kept = await jobs.keepAutomatic(media.id, {
      id,
      language: captions.language,
      storeKey,
    });
    if (!kept) await bucket.delete(storeKey);
  }
}
