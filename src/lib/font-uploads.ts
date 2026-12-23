/*
 * Font uploads that go straight to the bucket (app#1144) and are then
 * checked and kept (app#1145, app#1147). The editor or an agent asks for an
 * upload (startFontUpload), sends the file to the address it gets, says it's
 * sent (finishFontUpload), and asks how it went (fontUploadStatus) until it
 * is done or refused.
 *
 * The address is presigned for R2 when the Worker has its S3 keys
 * (r2-presign.ts), and otherwise the app's own one-time address
 * (/api/font-uploads/<token>, receiveFontUpload). Checking runs on the
 * FONT_QUEUE queue when it's bound (app#1145), and otherwise right away in
 * the Worker (processFontUpload).
 *
 * A page can start FONT_UPLOADS_PER_HOUR uploads an hour and keep
 * MAX_SITE_FONT_FAMILIES families; past either it's told how to contact us.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FontFormat, SiteFontFace } from '@levuche/ui';
import {
  type FileBucket,
  fontUploadKey,
  isFileId,
  isoIn,
  keepFont,
  type KeepFontResult,
  newToken,
  removeFont,
  sha256,
  storageUsed,
  sweptIfFull,
} from './files.ts';
import { cleanFontName, fontFace } from './font-faces.ts';
import type { FontAxis, FontScript } from './font-meta.ts';
import {
  FONT_UPLOADS_PER_HOUR,
  FONT_WEIGHTS,
  type FontWeightId,
  MAX_FONT_UPLOAD_BYTES,
} from './fonts.ts';
import { SITE_STORAGE_BYTES } from './pictures.ts';

/** How long an upload address works. */
export const FONT_UPLOAD_MINUTES = 10;

/** What the creator chose over what the file says. */
export interface FontChoices {
  name?: string;
  weight?: FontWeightId;
  italic?: boolean;
}

export type StartFontUploadResult =
  | { id: string; token: string }
  | { error: 'empty' | 'too-big' | 'bad-name' | 'busy' | 'full' };

/**
 * Starts an upload of a font of `bytes` for a site, by someone who ticked
 * that they may use it on the web: if it's no bigger than
 * MAX_FONT_UPLOAD_BYTES, a name typed for it is one a page can use
 * (cleanFontName: a name that isn't is refused here, never dropped for the
 * file's own without a word), the site has started fewer than
 * FONT_UPLOADS_PER_HOUR in the last hour, and it has room. Only the token's
 * hash is kept.
 */
export async function startFontUpload(
  db: D1Database,
  upload: { siteId: string; by: string; bytes: unknown } & FontChoices
): Promise<StartFontUploadResult> {
  const bytes = Number(upload.bytes);
  if (bytes === 0) return { error: 'empty' };
  if (!Number.isInteger(bytes) || bytes < 0 || bytes > MAX_FONT_UPLOAD_BYTES)
    return { error: 'too-big' };
  const typed = typeof upload.name === 'string' ? upload.name.trim() : '';
  if (typed && !cleanFontName(typed)) return { error: 'bad-name' };
  const recent = await db
    .prepare(
      'SELECT COUNT(*) AS n FROM font_uploads WHERE site_id = ?1 AND created_at > ?2'
    )
    .bind(upload.siteId, isoIn(-60))
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= FONT_UPLOADS_PER_HOUR) return { error: 'busy' };
  if ((await storageUsed(db, upload.siteId)) + bytes > SITE_STORAGE_BYTES)
    return { error: 'full' };
  const id = crypto.randomUUID();
  const token = newToken();
  await db
    .prepare(
      `INSERT INTO font_uploads (id, site_id, token_hash, bytes, name, weight,
         italic, uploaded_by, licence_by, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, ?9)`
    )
    .bind(
      id,
      upload.siteId,
      await sha256(token),
      bytes,
      cleanFontName(upload.name) ?? null,
      FONT_WEIGHTS.some((one) => one.id === upload.weight)
        ? upload.weight
        : null,
      upload.italic === undefined ? null : upload.italic ? 1 : 0,
      upload.by,
      isoIn(FONT_UPLOAD_MINUTES)
    )
    .run();
  return { id, token };
}

/** Why an upload was refused: a keepFont error or one of the upload's own. */
export type FontUploadReason =
  | Exclude<Extract<KeepFontResult, { error: string }>['error'], 'too-big'>
  | 'expired'
  | 'too-big'
  | 'needs-woff2'
  | 'too-big-to-keep'
  | 'no-name';

/** What the file said about itself, for the editor to show. */
export interface FontFound {
  family: string | null;
  style: string | null;
  weight: { from: number; to: number };
  italic: boolean;
  axes: FontAxis[];
  scripts: FontScript[];
}

export type FontUploadStatus =
  | { id: string; status: 'waiting' | 'checking' }
  | { id: string; status: 'done'; face: SiteFontFace; found: FontFound }
  | { id: string; status: 'refused'; reason: FontUploadReason };

interface FontUploadRow {
  id: string;
  site_id: string;
  status: FontUploadStatus['status'];
  bytes: number;
  name: string | null;
  weight: FontWeightId | null;
  italic: number | null;
  uploaded_by: string;
  licence_by: string;
  face: string | null;
  found: string | null;
  reason: FontUploadReason | null;
  expires_at: string;
}

const statusOf = (row: FontUploadRow): FontUploadStatus => {
  if (row.status === 'done' && row.face && row.found)
    return {
      id: row.id,
      status: 'done',
      face: JSON.parse(row.face) as SiteFontFace,
      found: JSON.parse(row.found) as FontFound,
    };
  if (row.status === 'refused')
    return { id: row.id, status: 'refused', reason: row.reason ?? 'broken' };
  if (row.status === 'waiting' && row.expires_at <= new Date().toISOString())
    return { id: row.id, status: 'refused', reason: 'expired' };
  return {
    id: row.id,
    status: row.status === 'done' ? 'checking' : row.status,
  };
};

/** Marks an upload refused, with why (also for the queue's checker). */
export async function refuseFontUpload(
  db: D1Database,
  id: string,
  reason: FontUploadReason
) {
  await db
    .prepare(
      `UPDATE font_uploads SET status = 'refused', reason = ?2, token_hash = NULL
       WHERE id = ?1`
    )
    .bind(id, reason)
    .run();
  return { id, status: 'refused', reason } as const;
}

/** How an upload of a site is going; null when the site has no such upload. */
export async function fontUploadStatus(
  db: D1Database,
  siteId: string,
  id: string
): Promise<FontUploadStatus | null> {
  if (!isFileId(id)) return null;
  const row = await db
    .prepare('SELECT * FROM font_uploads WHERE id = ?1 AND site_id = ?2')
    .bind(id, siteId)
    .first<FontUploadRow>();
  return row ? statusOf(row) : null;
}

/**
 * Keeps a file sent to the app's own one-time address: once, before the
 * address runs out, and no bigger than it was started for. Answers the
 * upload, for finishFontUpload.
 */
export async function receiveFontUpload(
  db: D1Database,
  bucket: FileBucket,
  token: string,
  sent: Uint8Array
): Promise<{ id: string; siteId: string } | { error: 'expired' | 'too-big' }> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { error: 'expired' };
  // Taking the token uses the address up, whatever happens next.
  const upload = await db
    .prepare(
      `UPDATE font_uploads SET token_hash = NULL
       WHERE token_hash = ?1 AND status = 'waiting' AND expires_at > ?2
       RETURNING id, site_id AS siteId, bytes`
    )
    .bind(await sha256(token), new Date().toISOString())
    .first<{ id: string; siteId: string; bytes: number }>();
  if (!upload) return { error: 'expired' };
  if (sent.length === 0 || sent.length > upload.bytes) {
    await refuseFontUpload(db, upload.id, 'too-big');
    return { error: 'too-big' };
  }
  await bucket.put(fontUploadKey(upload.id), sent);
  return { id: upload.id, siteId: upload.siteId };
}

/** The queue that checks fonts (app#1145), when it's bound. */
export interface FontQueue {
  send(message: { id: string }): Promise<unknown>;
}

/**
 * Starts checking a site's upload once its file is in the bucket: on the
 * queue when there is one, and otherwise right away. Asking again answers
 * how it's going, so a retry does no harm.
 */
export async function finishFontUpload(
  db: D1Database,
  bucket: FileBucket,
  upload: { siteId: string; id: string },
  queue?: FontQueue | null
): Promise<FontUploadStatus | null> {
  if (!isFileId(upload.id)) return null;
  const row = await db
    .prepare(
      `UPDATE font_uploads SET status = 'checking', token_hash = NULL
       WHERE id = ?1 AND site_id = ?2 AND status = 'waiting' AND expires_at > ?3
       RETURNING *`
    )
    .bind(upload.id, upload.siteId, new Date().toISOString())
    .first<FontUploadRow>();
  if (!row) return fontUploadStatus(db, upload.siteId, upload.id);
  const file = await bucket.get(fontUploadKey(row.id));
  if (!file) return refuseFontUpload(db, row.id, 'expired');
  await file.body.cancel();
  if (file.size === 0 || file.size > row.bytes) {
    await bucket.delete(fontUploadKey(row.id));
    return refuseFontUpload(db, row.id, 'too-big');
  }
  if (queue) {
    await queue.send({ id: row.id });
    return { id: row.id, status: 'checking' };
  }
  return processFontUpload(db, bucket, row.id);
}

/**
 * Checks and keeps an upload's file (keepFont), or says why it can't be
 * kept, and removes the sent file either way. `prepared` is the file to
 * keep in place of the one sent, as the queue's checker makes it smaller
 * (app#1145); without it the file is kept as it was sent.
 */
export async function processFontUpload(
  db: D1Database,
  bucket: FileBucket,
  id: string,
  prepared?: { bytes: Uint8Array; format?: FontFormat }
): Promise<FontUploadStatus> {
  const row = await db
    .prepare("SELECT * FROM font_uploads WHERE id = ?1 AND status = 'checking'")
    .bind(id)
    .first<FontUploadRow>();
  if (!row) {
    const now = await db
      .prepare('SELECT * FROM font_uploads WHERE id = ?1')
      .bind(id)
      .first<FontUploadRow>();
    return now ? statusOf(now) : { id, status: 'refused', reason: 'expired' };
  }
  let bytes = prepared?.bytes;
  if (!bytes) {
    const file = await bucket.get(fontUploadKey(id));
    if (!file) return refuseFontUpload(db, id, 'expired');
    bytes = new Uint8Array(await new Response(file.body).arrayBuffer());
  }
  await bucket.delete(fontUploadKey(id));
  const font = {
    siteId: row.site_id,
    by: row.uploaded_by,
    bytes,
    licenceBy: row.licence_by,
  };
  const kept = await sweptIfFull(db, bucket, row.site_id, () =>
    keepFont(db, bucket, font)
  );
  if ('error' in kept)
    return refuseFontUpload(
      db,
      id,
      kept.error !== 'too-big'
        ? kept.error
        : prepared
          ? 'too-big-to-keep'
          : 'needs-woff2'
    );
  const { info } = kept.font;
  const family = cleanFontName(row.name) ?? cleanFontName(info.family);
  if (!family) {
    // Nothing will name this file, so it goes now, not at the next sweep.
    await removeFont(db, bucket, kept.font.id);
    return refuseFontUpload(db, id, 'no-name');
  }
  const face = fontFace({
    id: kept.font.id,
    format: kept.font.format,
    family,
    weight: row.weight ?? info.weight,
    italic: row.italic === null ? info.italic : row.italic === 1,
    public: bucket.publicFonts,
  });
  const found: FontFound = {
    family: info.family,
    style: info.style,
    weight: info.weight,
    italic: info.italic,
    axes: info.axes,
    scripts: info.scripts,
  };
  await db
    .prepare(
      `UPDATE font_uploads SET status = 'done', font_id = ?2, face = ?3,
         found = ?4 WHERE id = ?1`
    )
    .bind(id, kept.font.id, JSON.stringify(face), JSON.stringify(found))
    .run();
  return { id, status: 'done', face, found };
}
