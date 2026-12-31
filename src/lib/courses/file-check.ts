/*
 * The malware check of a lesson's file (courses-checker/). A file waits
 * under `course-files/incoming/`. Once it's found clean, those very bytes
 * are copied to its own key, which is the only one a link is ever made for:
 * a file nobody checked can't be opened, whatever else goes wrong.
 *
 * Shared by the checker Worker and the app, which only counts on it for the
 * stand-in the tests use.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FileBucket } from '../files.ts';
import {
  courseFileKey,
  courseUploadKey,
  type Media,
  mediaJobs,
} from './media-store.ts';
import type { FailReason } from './media-view.ts';

/** The files bucket, with what a check needs to know it's the same file. */
export interface CourseBucket extends Pick<FileBucket, 'delete'> {
  get(
    key: string,
    options?: {
      range?: { offset: number; length: number };
      onlyIf?: { etagMatches: string };
    }
  ): Promise<{ body?: ReadableStream; size: number; etag: string } | null>;
  put(
    key: string,
    value: Uint8Array | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
}

/** What a look at a file came to. */
export type Verdict =
  | { is: 'clean'; sha256: string }
  | { is: 'harmful' }
  /** It can't be looked into, such as an archive with a password. */
  | { is: 'unsure' }
  /** The checker didn't answer: try again. */
  | { is: 'down' };

export type Scan = (body: ReadableStream, bytes: number) => Promise<Verdict>;

export interface CheckParts {
  db: D1Database;
  bucket: CourseBucket;
  clock?: () => Date;
}

/**
 * Checks one file and says so in its row. `again` when it couldn't be done
 * now; asked twice of the same file, the second finds it done.
 */
export async function checkFile(
  { db, bucket, clock }: CheckParts,
  id: string,
  scan: Scan
): Promise<'done' | 'again'> {
  const jobs = mediaJobs(db, clock);
  const media = await jobs.byId(id);
  if (!media || !waits(media)) return 'done';
  const from = courseUploadKey(id);
  const refuse = async (failReason: FailReason) => {
    // Another try may have been faster: then its bytes have only moved.
    const now = await jobs.byId(id);
    if (!now || !waits(now)) return 'done' as const;
    await bucket.delete(from);
    await jobs.update(
      id,
      {
        state: 'failed',
        failReason,
        ...(failReason === 'malware' ? { check: 'blocked' } : {}),
      },
      ['ready']
    );
    return 'done' as const;
  };

  const sent = await bucket.get(from);
  if (!sent?.body) return refuse('never-arrived');
  if (sent.size !== media.bytes) {
    await sent.body.cancel();
    return refuse('wrong-size');
  }
  const verdict = await scan(sent.body, sent.size);
  if (verdict.is === 'down') return 'again';
  if (verdict.is === 'harmful') return refuse('malware');
  if (verdict.is === 'unsure') return refuse('check-failed');

  // The upload's address may still work: copy what was looked at, or nothing.
  const same = await bucket.get(from, { onlyIf: { etagMatches: sent.etag } });
  if (!same?.body) return 'again';
  await bucket.put(courseFileKey(id), same.body, {
    httpMetadata: { contentType: media.mime ?? 'application/octet-stream' },
  });
  const kept = await jobs.update(
    id,
    { check: 'clear', sha256: verdict.sha256 },
    ['ready']
  );
  // Removed meanwhile: its bytes go with it.
  await bucket.delete(kept ? from : [from, courseFileKey(id)]);
  return 'done';
}

const waits = (media: Media) =>
  media.store === 'r2' &&
  media.state === 'ready' &&
  media.check === 'waiting' &&
  media.deletedAt === null;

/** Gives up on a file no try could check, so its creator hears of it. */
export async function giveUpChecking(
  { db, bucket, clock }: CheckParts,
  id: string
): Promise<void> {
  const jobs = mediaJobs(db, clock);
  const media = await jobs.byId(id);
  if (!media || !waits(media)) return;
  await jobs.update(id, { state: 'failed', failReason: 'check-failed' }, [
    'ready',
  ]);
  await bucket.delete(courseUploadKey(id));
}

/**
 * The tests' stand-in for the checker: it knows one harmful file, the made-up
 * one every malware checker is tried with.
 */
export const standInScan: Scan = async (body) => {
  const bytes = new Uint8Array(await new Response(body).arrayBuffer());
  const mark = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 4096)).includes(mark))
    return { is: 'harmful' };
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return {
    is: 'clean',
    sha256: [...new Uint8Array(digest)]
      .map((one) => one.toString(16).padStart(2, '0'))
      .join(''),
  };
};
