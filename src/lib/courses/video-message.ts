/*
 * A message from the video's host (src/app/api/webhooks/video/route.ts).
 * It only says which video to look at: what's true is read from the host.
 */
import { mediaJobs } from './media-store.ts';
import { HostDown } from './video/host.ts';
import { type SyncParts, syncVideo, uploadKey } from './video-sync.ts';

/** `again` asks the host to send it once more. */
export type MessageAnswer =
  'done' | 'not-used' | 'unknown' | 'forged' | 'not-set-up' | 'again';

export async function takeHostMessage(
  parts: SyncParts,
  body: string,
  headers: Headers
): Promise<MessageAnswer> {
  const { db, host, clock } = parts;
  const message = await host.readMessage(body, headers);
  if (message === null) return 'not-used';
  if (typeof message === 'string') return message;
  const jobs = mediaJobs(db, clock);
  const media =
    (message.videoId && (await jobs.byStoreKey(host.name, message.videoId))) ||
    (message.uploadId &&
      (await jobs.byStoreKey(host.name, uploadKey(message.uploadId))));
  // Another environment's, or one that was deleted meanwhile.
  if (!media) return 'unknown';
  try {
    await syncVideo(parts, media);
    return 'done';
  } catch (error) {
    if (error instanceof HostDown) return 'again';
    throw error;
  }
}
