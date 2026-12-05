/*
 * Cover pictures for YouTube sections on live pages (#262). Left to itself,
 * ui's YouTubeVideo shows YouTube's own cover from Google's i.ytimg.com, so
 * every visit would tell Google who is looking before anything is pressed.
 * Instead, when a page is published, each YouTube section with no cover of
 * the creator's gets a copy of YouTube's, kept with the site's own pictures
 * (keepPicture) and put in the published version only: the draft keeps
 * what the creator chose. A live page with no cover shows none
 * (page-blocks.tsx), so a cover that couldn't be copied loads nothing
 * from Google either.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { youtubeId } from '@levuche/ui';
import type { SiteSnapshot, VideoCovers } from './db.ts';
import { type FileBucket, fileUrl, keepPicture } from './files.ts';
import { fetchLinkPicture, type FetchOptions } from './link-details.ts';
import { MAX_PICTURE_BYTES } from './pictures.ts';
import { appUrl } from './site.ts';

/** YouTube's own cover of a video, 480 by 360. */
export const youtubeCover = (id: string) =>
  `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** How long publishing waits for one cover. */
const COVER_MS = 4000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The YouTube sections of `snapshot` with no cover of the creator's: each
 * one's id, its video setting as saved and the video's id.
 */
export function coverlessVideos(snapshot: Pick<SiteSnapshot, 'pages'>) {
  return snapshot.pages.flatMap((page) =>
    page.blocks.flatMap((block) => {
      if (block.type !== 'youtube-video' || !isRecord(block.props)) return [];
      const { poster, video } = block.props;
      if (typeof poster === 'string' && poster.trim()) return [];
      if (typeof video !== 'string') return [];
      const id = youtubeId(video);
      return id ? [{ blockId: block.id, video, id }] : [];
    })
  );
}

/**
 * A copy of YouTube's cover for each YouTube section of `snapshot` with no
 * cover of its own, by section, for store.publish: the copy an earlier
 * publish kept for the same video, while the site still has it, or a new
 * one. A cover that can't be read or kept (YouTube slow or down, the
 * site's pictures full) is left out, and the live page shows none.
 */
export async function videoCovers(
  db: D1Database,
  bucket: FileBucket,
  {
    siteId,
    by,
    snapshot,
    fetch,
  }: {
    siteId: string;
    by: string;
    snapshot: Pick<SiteSnapshot, 'pages'>;
    fetch?: FetchOptions['fetch'];
  }
): Promise<VideoCovers> {
  const wanted = coverlessVideos(snapshot);
  if (wanted.length === 0) return {};
  const ids = [...new Set(wanted.map((w) => w.id))];
  // The join drops a copy that was swept since.
  const { results } = await db
    .prepare(
      `SELECT c.video_id AS id, c.file_id AS file FROM video_covers c
       JOIN files f ON f.id = c.file_id AND f.site_id = c.site_id
       WHERE c.site_id = ?1 AND c.video_id IN (SELECT value FROM json_each(?2))`
    )
    .bind(siteId, JSON.stringify(ids))
    .all<{ id: string; file: string }>();
  const files = new Map(results.map((row) => [row.id, row.file]));
  await Promise.all(
    ids
      .filter((id) => !files.has(id))
      .map(async (id) => {
        const bytes = await fetchLinkPicture(
          youtubeCover(id),
          MAX_PICTURE_BYTES,
          { fetch, timeoutMs: COVER_MS }
        );
        if (!bytes) return;
        const kept = await keepPicture(db, bucket, { siteId, by, bytes });
        if (!('file' in kept)) return;
        await db
          .prepare(
            `INSERT INTO video_covers (site_id, video_id, file_id)
             VALUES (?1, ?2, ?3)
             ON CONFLICT (site_id, video_id) DO UPDATE SET
             file_id = excluded.file_id, created_at = excluded.created_at`
          )
          .bind(siteId, id, kept.file.id)
          .run();
        files.set(id, kept.file.id);
      })
  );
  return Object.fromEntries(
    wanted.flatMap(({ blockId, video, id }) => {
      const file = files.get(id);
      return file ? [[blockId, { video, poster: fileUrl(appUrl, file) }]] : [];
    })
  );
}
