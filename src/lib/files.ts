/*
 * Pictures a site keeps (#24), and short clips for a video background
 * (app#999, clips.ts): the rows in D1 (migrations/0005_files.sql)
 * and the bytes in R2. An upload goes in two steps. The editor asks for an
 * upload address (startUpload), which checks the type, the size and the
 * site's storage; the browser then sends the picture straight to that
 * address (src/app/api/uploads/[token]/route.ts, finishUpload), which reads
 * and cleans the bytes before keeping them. Pictures no draft, version or
 * theme, sharing picture or site icon uses any more are removed
 * (sweepFiles).
 *
 * The database and the bucket are passed in, so this runs in tests too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { FontFormat } from '@levuche/ui';
import {
  CLIP_SECONDS_ALLOWED,
  cleanClip,
  clipTypeOf,
  isClipType,
  MAX_CLIP_BYTES,
  readClip,
  type ClipType,
} from './clips.ts';
import { isFileId } from './file-id.ts';
import { readFontInfo, type FontInfo } from './font-meta.ts';
import {
  FONT_FILES,
  MAX_FONT_BYTES,
  MAX_SITE_FONT_FAMILIES,
  MAX_SITE_FONTS,
  publicFontKey,
  publicFontKeys,
} from './fonts.ts';
import { KEPT_VERSION_SQL } from './versions-kept.ts';
import {
  isPictureType,
  MAX_PICTURE_BYTES,
  MAX_SIDE,
  readPicture,
  SITE_STORAGE_BYTES,
  stripPictureData,
  type PictureType,
} from './pictures.ts';

/** The parts of an R2 bucket used here. */
export interface FileBucket {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<unknown>;
  /**
   * The object's bytes, or only `range` of them (a clip played from the
   * middle, app#999). `size` is always the whole object's.
   */
  get(
    key: string,
    options?: { range?: { offset: number; length: number } }
  ): Promise<{
    body: ReadableStream;
    size: number;
  } | null>;
  delete(keys: string | string[]): Promise<void>;
  /**
   * Whether every font kept in this bucket is also kept on
   * fonts.levuche.page (app#1148, `withPublicFonts`), so a design can name
   * it there.
   */
  readonly publicFonts?: boolean;
}

/** How long a font on fonts.levuche.page is cached: it never changes. */
const PUBLIC_FONT_CACHE = 'public, max-age=31536000, immutable';

/** The kind of font a stored object's content type names, if any. */
function fontFormatOf(contentType: string | undefined): FontFormat | null {
  for (const format of Object.keys(FONT_FILES) as FontFormat[])
    if (
      contentType === FONT_FILES[format].type ||
      contentType === `font/${format}`
    )
      return format;
  return null;
}

/**
 * The files bucket, with every uploaded font also kept in the bucket that
 * serves fonts.levuche.page (app#1148): a font put under `fonts/<id>` is
 * put there under `u/<id>.<ending>` too, and taken away with it. So a font
 * on a page loads without starting the app, and nothing that keeps or
 * clears fonts needs to know. Pictures and everything else are untouched.
 */
export function withPublicFonts(
  files: FileBucket,
  fonts: Pick<FileBucket, 'put' | 'delete'>
): FileBucket {
  const prefix = fontKey('');
  return {
    publicFonts: true,
    get: (key, options) => files.get(key, options),
    async put(key, value, options) {
      const done = await files.put(key, value, options);
      const format = fontFormatOf(options?.httpMetadata?.contentType);
      if (key.startsWith(prefix) && format)
        await fonts.put(
          publicFontKey(key.slice(prefix.length), format),
          value,
          {
            httpMetadata: {
              contentType: FONT_FILES[format].type,
              cacheControl: PUBLIC_FONT_CACHE,
            },
          }
        );
      return done;
    },
    async delete(keys) {
      await files.delete(keys);
      const gone = (Array.isArray(keys) ? keys : [keys])
        .filter((key) => key.startsWith(prefix))
        .flatMap((key) => publicFontKeys(key.slice(prefix.length)));
      if (gone.length) await fonts.delete(gone);
    },
  };
}

/**
 * Puts a font kept before app#1148 on fonts.levuche.page, once: the first
 * time its old address is asked for. False when its file is gone.
 */
export async function copyFontToPublic(
  files: FileBucket,
  fonts: FileBucket,
  font: { id: string; format: FontFormat }
): Promise<boolean> {
  const key = publicFontKey(font.id, font.format);
  const there = await fonts.get(key, { range: { offset: 0, length: 1 } });
  if (there) {
    await there.body.cancel();
    return true;
  }
  const object = await files.get(fontKey(font.id));
  if (!object) return false;
  const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
  await fonts.put(key, bytes, {
    httpMetadata: {
      contentType: FONT_FILES[font.format].type,
      cacheControl: PUBLIC_FONT_CACHE,
    },
  });
  return true;
}

/** How long an upload address works. */
export const UPLOAD_MINUTES = 10;

/** How long an unused picture is kept, so one being chosen isn't removed. */
export const KEEP_UNUSED_MINUTES = 60;

export const fileKey = (id: string) => `files/${id}`;

/** Where an uploaded font's bytes are kept (C11). */
export const fontKey = (id: string) => `fonts/${id}`;

/** Where a font is sent before it's checked and kept (app#1144). */
export const fontUploadKey = (id: string) => `font-uploads/${id}`;

/** The address a picture is shown at, under the app's own address. */
export const fileUrl = (appUrl: string, id: string) =>
  `${appUrl.replace(/\/$/, '')}/files/${id}`;

export { isFileId };

export const isoIn = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/** A new upload token: 32 random bytes, as hex. */
export const newToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

/**
 * The bytes a site holds or has been promised: its pictures, its fonts
 * (C11), and uploads that may still arrive.
 */
export async function storageUsed(db: D1Database, siteId: string) {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COALESCE(SUM(bytes), 0) FROM files WHERE site_id = ?1) +
         (SELECT COALESCE(SUM(bytes), 0) FROM site_fonts WHERE site_id = ?1) +
         (SELECT COALESCE(SUM(bytes), 0) FROM uploads
          WHERE site_id = ?1 AND expires_at > ?2) +
         (SELECT COALESCE(SUM(bytes), 0) FROM font_uploads
          WHERE site_id = ?1 AND (status = 'checking'
            OR (status = 'waiting' AND expires_at > ?2))) AS used`
    )
    .bind(siteId, new Date().toISOString())
    .first<{ used: number }>();
  return row?.used ?? 0;
}

export type StartResult =
  { token: string } | { error: 'wrong-type' | 'too-big' | 'full' };

/** A kept file's type: a picture's, or a clip's (app#999). */
export type FileType = PictureType | ClipType;

/** The most a file of `type` can be. */
export const maxBytesOf = (type: FileType) =>
  isClipType(type) ? MAX_CLIP_BYTES : MAX_PICTURE_BYTES;

/** The most any upload can be, before its type is known. */
export const MAX_UPLOAD_BYTES = Math.max(MAX_PICTURE_BYTES, MAX_CLIP_BYTES);

/**
 * An upload address for one picture or clip of `type` and `bytes`, if the
 * site has room for it. `clip` says which was asked for, so a picture
 * button can't be used to send a clip, or the other way round. Only the
 * token's hash is kept.
 */
export async function startUpload(
  db: D1Database,
  upload: {
    siteId: string;
    type: unknown;
    bytes: unknown;
    by: string;
    clip?: boolean;
  }
): Promise<StartResult> {
  const typeFits = upload.clip
    ? isClipType(upload.type)
    : isPictureType(upload.type);
  if (!typeFits) return { error: 'wrong-type' };
  const bytes = Number(upload.bytes);
  if (
    !Number.isInteger(bytes) ||
    bytes <= 0 ||
    bytes > maxBytesOf(upload.type as FileType)
  )
    return { error: 'too-big' };
  if ((await storageUsed(db, upload.siteId)) + bytes > SITE_STORAGE_BYTES)
    return { error: 'full' };
  const token = newToken();
  await db
    .prepare(
      `INSERT INTO uploads (token_hash, site_id, type, bytes, uploaded_by, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    )
    .bind(
      await sha256(token),
      upload.siteId,
      upload.type,
      bytes,
      upload.by,
      isoIn(UPLOAD_MINUTES)
    )
    .run();
  return { token };
}

export interface StoredFile {
  id: string;
  siteId: string;
  type: FileType;
  bytes: number;
  width: number;
  height: number;
}

export type FinishResult =
  | { file: StoredFile }
  | {
      error:
        | 'expired'
        | 'wrong-type'
        | 'too-big'
        | 'too-large'
        | 'too-long'
        | 'broken'
        | 'full';
      /** Whether a clip (app#999) was being sent, for the words used. */
      clip?: boolean;
    };

/**
 * Keeps the picture sent to an upload address: once, before the address
 * runs out, only of the type and size it was given for, and only once its
 * camera and location data are out.
 */
export async function finishUpload(
  db: D1Database,
  bucket: FileBucket,
  token: string,
  sent: Uint8Array
): Promise<FinishResult> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { error: 'expired' };
  // Taking the row uses the address up, whatever happens next.
  const upload = await db
    .prepare(
      `DELETE FROM uploads WHERE token_hash = ?1 AND expires_at > ?2
       RETURNING site_id AS siteId, type, bytes, uploaded_by AS uploadedBy`
    )
    .bind(await sha256(token), new Date().toISOString())
    .first<{
      siteId: string;
      type: FileType;
      bytes: number;
      uploadedBy: string;
    }>();
  if (!upload) return { error: 'expired' };
  if (isClipType(upload.type)) {
    if (sent.length === 0 || sent.length > upload.bytes)
      return { error: 'too-big', clip: true };
    return keepClip(db, bucket, {
      siteId: upload.siteId,
      by: upload.uploadedBy,
      bytes: sent,
      type: upload.type,
    });
  }
  if (
    sent.length === 0 ||
    sent.length > Math.min(upload.bytes, MAX_PICTURE_BYTES)
  )
    return { error: 'too-big' };

  const kept = await keepPicture(db, bucket, {
    siteId: upload.siteId,
    by: upload.uploadedBy,
    bytes: sent,
    type: upload.type,
  });
  return kept;
}

/**
 * A picture's bytes as keepPicture would keep them, before it looks at the
 * site's room: read as a JPEG, PNG or WebP (of `type`, when given), no
 * bigger than MAX_SIDE, with their camera and location data out. Writes
 * nothing, so a check can ask it too (kept-pictures.ts).
 */
export function pictureToKeep(
  sent: Uint8Array,
  type?: PictureType
):
  | { info: NonNullable<ReturnType<typeof readPicture>>; clean: Uint8Array }
  | { error: 'too-big' | 'wrong-type' | 'broken' | 'too-large' } {
  if (sent.length === 0 || sent.length > MAX_PICTURE_BYTES)
    return { error: 'too-big' };
  const info = readPicture(sent);
  if (!info || (type && info.type !== type)) return { error: 'wrong-type' };
  if (info.width < 1 || info.height < 1) return { error: 'broken' };
  if (info.width > MAX_SIDE || info.height > MAX_SIDE)
    return { error: 'too-large' };
  const clean = stripPictureData(sent, info.type);
  if (!clean) return { error: 'broken' };
  return { info, clean };
}

/**
 * Keeps a picture's bytes for a site: once they read as a JPEG, PNG or WebP
 * (of `type`, when given), no bigger than MAX_SIDE, with their camera and
 * location data out, and only while the site has room. Uploads end here,
 * and so do pictures copied from a linked page (#5).
 */
export async function keepPicture(
  db: D1Database,
  bucket: FileBucket,
  picture: { siteId: string; by: string; bytes: Uint8Array; type?: PictureType }
): Promise<FinishResult> {
  const ready = pictureToKeep(picture.bytes, picture.type);
  if ('error' in ready) return ready;
  const { info, clean } = ready;
  if (
    (await storageUsed(db, picture.siteId)) + clean.length >
    SITE_STORAGE_BYTES
  )
    return { error: 'full' };

  const id = crypto.randomUUID();
  await bucket.put(fileKey(id), clean, {
    httpMetadata: { contentType: info.type },
  });
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    )
    .bind(
      id,
      picture.siteId,
      info.type,
      clean.length,
      info.width,
      info.height,
      picture.by
    )
    .run();
  return {
    file: {
      id,
      siteId: picture.siteId,
      type: info.type,
      bytes: clean.length,
      width: info.width,
      height: info.height,
    },
  };
}

/**
 * Keeps a clip for a video background (app#999): once its bytes read as an
 * MP4 or WebM file (of `type`, when given), no bigger than MAX_CLIP_BYTES,
 * no longer than about MAX_CLIP_SECONDS and no bigger than MAX_SIDE, with
 * its text and place data blanked (clips.ts), and only while the site has
 * room. Kept beside the pictures, so it's shown, checked on publish and
 * removed when unused just as they are.
 */
export async function keepClip(
  db: D1Database,
  bucket: FileBucket,
  clip: { siteId: string; by: string; bytes: Uint8Array; type?: ClipType }
): Promise<FinishResult> {
  const sent = clip.bytes;
  if (sent.length === 0 || sent.length > MAX_CLIP_BYTES)
    return { error: 'too-big', clip: true };
  const info = readClip(sent);
  if (!info) {
    // A file that starts as a clip but can't be read through is broken;
    // anything else isn't a clip at all.
    return { error: clipTypeOf(sent) ? 'broken' : 'wrong-type', clip: true };
  }
  if (clip.type && info.type !== clip.type)
    return { error: 'wrong-type', clip: true };
  if (info.seconds > CLIP_SECONDS_ALLOWED)
    return { error: 'too-long', clip: true };
  if (info.width > MAX_SIDE || info.height > MAX_SIDE)
    return { error: 'too-large', clip: true };
  const clean = cleanClip(sent, info.type);
  if (!clean) return { error: 'broken', clip: true };
  if ((await storageUsed(db, clip.siteId)) + clean.length > SITE_STORAGE_BYTES)
    return { error: 'full', clip: true };

  const id = crypto.randomUUID();
  await bucket.put(fileKey(id), clean, {
    httpMetadata: { contentType: info.type },
  });
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    )
    .bind(
      id,
      clip.siteId,
      info.type,
      clean.length,
      info.width,
      info.height,
      clip.by
    )
    .run();
  return {
    file: {
      id,
      siteId: clip.siteId,
      type: info.type,
      bytes: clean.length,
      width: info.width,
      height: info.height,
    },
  };
}

export interface StoredFont {
  id: string;
  siteId: string;
  format: FontFormat;
  bytes: number;
  /** What the file says about itself (app#1146). */
  info: FontInfo;
}

export type KeepFontResult =
  | { font: StoredFont }
  | {
      error:
        | 'wrong-type'
        | 'broken'
        | 'restricted'
        | 'too-big'
        | 'too-many'
        | 'too-many-families'
        | 'full';
    };

/**
 * Keeps a font file for a site (C11): once it reads as a WOFF2, WOFF,
 * TrueType or OpenType file whose tables say what it is and whose maker
 * lets it be embedded (font-meta.ts, app#1146), no bigger than
 * MAX_FONT_BYTES, while the site keeps fewer than MAX_SITE_FONTS files and
 * MAX_SITE_FONT_FAMILIES families (app#1147; a new style of a family it
 * keeps still fits) and has room. Its row keeps what the file says (family, weights, style, axes,
 * scripts) and, for an upload, who ticked that they may use it on the web.
 * The name a page uses for it is the theme's, checked there.
 */
export async function keepFont(
  db: D1Database,
  bucket: FileBucket,
  font: {
    siteId: string;
    by: string;
    bytes: Uint8Array;
    /** Who ticked "I may use this font on the web"; left out for a copy. */
    licenceBy?: string;
  }
): Promise<KeepFontResult> {
  const sent = font.bytes;
  if (sent.length === 0 || sent.length > MAX_FONT_BYTES)
    return { error: 'too-big' };
  const read = readFontInfo(sent);
  if ('error' in read) return { error: read.error };
  const { info } = read;
  const count = await db
    .prepare('SELECT COUNT(*) AS n FROM site_fonts WHERE site_id = ?1')
    .bind(font.siteId)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_SITE_FONTS) return { error: 'too-many' };
  const families = await db
    .prepare(
      `SELECT COUNT(DISTINCT family) AS n,
         MAX(family = ?2) AS kept
       FROM site_fonts WHERE site_id = ?1 AND family IS NOT NULL`
    )
    .bind(font.siteId, info.family)
    .first<{ n: number; kept: number | null }>();
  if (!families?.kept && (families?.n ?? 0) >= MAX_SITE_FONT_FAMILIES)
    return { error: 'too-many-families' };
  if ((await storageUsed(db, font.siteId)) + sent.length > SITE_STORAGE_BYTES)
    return { error: 'full' };
  const id = crypto.randomUUID();
  await bucket.put(fontKey(id), sent, {
    httpMetadata: { contentType: FONT_FILES[info.format].type },
  });
  await db
    .prepare(
      `INSERT INTO site_fonts (id, site_id, format, bytes, uploaded_by,
         family, weight_from, weight_to, italic, axes, scripts,
         licence_by, licence_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12,
         CASE WHEN ?12 IS NULL THEN NULL
           ELSE strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END)`
    )
    .bind(
      id,
      font.siteId,
      info.format,
      sent.length,
      font.by,
      info.family,
      info.weight.from,
      info.weight.to,
      info.italic ? 1 : 0,
      JSON.stringify(info.axes),
      JSON.stringify(info.scripts),
      font.licenceBy ?? null
    )
    .run();
  return {
    font: {
      id,
      siteId: font.siteId,
      format: info.format,
      bytes: sent.length,
      info,
    },
  };
}

/**
 * Takes a kept font away, file and row: for one kept a moment ago that
 * nothing will name (an upload refused for its name). A font a page used
 * goes with sweepFiles instead, once no kept version names it.
 */
export async function removeFont(
  db: D1Database,
  bucket: FileBucket,
  id: string
) {
  if (!isFileId(id)) return;
  await bucket.delete(fontKey(id));
  await db.prepare('DELETE FROM site_fonts WHERE id = ?1').bind(id).run();
}

/** A kept font, to serve it: only one that still has its row. */
export async function storedFont(db: D1Database, id: string) {
  if (!isFileId(id)) return null;
  return db
    .prepare('SELECT id, format, bytes FROM site_fonts WHERE id = ?1')
    .bind(id)
    .first<{ id: string; format: FontFormat; bytes: number }>();
}

/**
 * A kept picture, to show it: only one that still has its row. `db` can be
 * a D1 session, so the read can come from the nearest read replica.
 */
export async function storedFile(db: Pick<D1Database, 'prepare'>, id: string) {
  if (!isFileId(id)) return null;
  return db
    .prepare('SELECT id, type, bytes, width FROM files WHERE id = ?1')
    .bind(id)
    .first<{ id: string; type: FileType; bytes: number; width: number }>();
}

/**
 * Which of `ids` are pictures kept for `siteId` (#21): an id missing here
 * was uploaded for another page, or has gone, and would show nothing.
 */
export async function keptFiles(
  db: D1Database,
  siteId: string,
  ids: readonly string[]
): Promise<Set<string>> {
  const wanted = [...new Set(ids)].filter(isFileId);
  if (wanted.length === 0) return new Set();
  const { results } = await db
    .prepare(
      `SELECT id FROM files WHERE site_id = ?1
       AND id IN (SELECT value FROM json_each(?2))`
    )
    .bind(siteId, JSON.stringify(wanted))
    .all<{ id: string }>();
  return new Set(results.map((row) => row.id));
}

/**
 * The kept versions' snapshots (KEPT_VERSIONS), picked before any of them is
 * searched. MATERIALIZED, so that is done once: written as a condition
 * inside the search, SQLite looked for each picture in every version ever
 * published first, and only then asked whether the version was kept.
 */
const KEPT_SNAPSHOTS = `WITH kept AS MATERIALIZED (
  SELECT v.snapshot FROM versions v WHERE v.site_id = ?1
    AND ${KEPT_VERSION_SQL})`;

/**
 * Removes a site's pictures that nothing uses: not its draft (on any page,
 * removed ones too, so a page brought back keeps its pictures), not one of
 * its last ten published versions or the live one (KEPT_VERSIONS, #1201),
 * not a report's copy of the page, not its theme or its sharing picture and icon (C17),
 * not a discarded draft that can still be put back (app#1061), not what
 * a live section shows since it was published (live_reads, #253), and not
 * what a course tells buyers with a picture (its teachers, docs/COURSES.md).
 * Files inside lessons aren't in `files` at all: this never sees them.
 * Pictures newer than an hour stay, as
 * one may be between upload and save. Also clears its spent upload
 * addresses and a discarded draft the draft has since moved on from.
 * Returns how many pictures went.
 *
 * Nobody waits for it: a route or a server action runs it with `after()`,
 * once its answer is sent. Only an upload with no room left does
 * (sweptIfFull). What to remove is found in one trip to the database, so it
 * is settled before the browser's next save.
 */
export async function sweepFiles(
  db: D1Database,
  bucket: FileBucket,
  siteId: string
): Promise<number> {
  const now = new Date().toISOString();
  const before = new Date(
    Date.now() - KEEP_UNUSED_MINUTES * 60_000
  ).toISOString();
  const [, files, , fonts, spent] = await db.batch<{ id: string }>([
    // A discarded draft is kept only until the draft changes again
    // (siteStore.discarded): after that nothing can put it back.
    db
      .prepare(
        `DELETE FROM discarded_drafts WHERE site_id = ?1 AND draft_changed_at !=
         (SELECT draft_changed_at FROM sites WHERE id = ?1)`
      )
      .bind(siteId),
    db
      .prepare(
        `${KEPT_SNAPSHOTS}
         SELECT f.id FROM files f
         WHERE f.site_id = ?1 AND f.created_at < ?2
           AND NOT EXISTS (
             SELECT 1 FROM blocks b JOIN pages p ON p.id = b.page_id
             WHERE p.site_id = ?1 AND instr(b.props, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM kept WHERE instr(kept.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM reports r
             WHERE r.site_id = ?1 AND instr(r.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM discarded_drafts d
             WHERE d.site_id = ?1 AND instr(d.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM live_reads l
             WHERE l.site_id = ?1 AND instr(l.data, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM sites s WHERE s.id = ?1 AND (instr(s.theme, f.id) > 0
               OR instr(coalesce(s.share_picture, ''), f.id) > 0
               OR instr(coalesce(s.site_icon, ''), f.id) > 0))
           AND NOT EXISTS (
             SELECT 1 FROM courses c
             WHERE c.site_id = ?1 AND instr(c.facts_json, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM course_releases r JOIN courses c
             ON c.id = r.course_id
             WHERE c.site_id = ?1 AND instr(r.facts_json, f.id) > 0)`
      )
      .bind(siteId, before),
    db
      .prepare('DELETE FROM uploads WHERE site_id = ?1 AND expires_at <= ?2')
      .bind(siteId, now),
    // Fonts (C11) live only in the theme, the kept versions published with
    // it, a report's copy and a discarded draft's theme.
    db
      .prepare(
        `${KEPT_SNAPSHOTS}
         SELECT f.id FROM site_fonts f
         WHERE f.site_id = ?1 AND f.created_at < ?2
           AND NOT EXISTS (
             SELECT 1 FROM kept WHERE instr(kept.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM reports r
             WHERE r.site_id = ?1 AND instr(r.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM discarded_drafts d
             WHERE d.site_id = ?1 AND instr(d.snapshot, f.id) > 0)
           AND NOT EXISTS (
             SELECT 1 FROM sites s WHERE s.id = ?1 AND instr(s.theme, f.id) > 0)`
      )
      .bind(siteId, before),
    // Font uploads (app#1144) count towards the hour's limit, then go after
    // a day, with any file one left behind.
    db
      .prepare(
        'DELETE FROM font_uploads WHERE site_id = ?1 AND created_at < ?2 RETURNING id'
      )
      .bind(siteId, new Date(Date.now() - 86_400_000).toISOString()),
  ]);
  if (spent.results.length)
    await bucket.delete(spent.results.map((row) => fontUploadKey(row.id)));
  const ids = files.results.map((row) => row.id);
  const fontIds = fonts.results.map((row) => row.id);
  if (ids.length === 0 && fontIds.length === 0) return 0;
  await bucket.delete([...ids.map(fileKey), ...fontIds.map(fontKey)]);
  await db.batch([
    ...ids.map((id) => db.prepare('DELETE FROM files WHERE id = ?1').bind(id)),
    ...fontIds.map((id) =>
      db.prepare('DELETE FROM site_fonts WHERE id = ?1').bind(id)
    ),
  ]);
  return ids.length + fontIds.length;
}

/** The refusals that clearing out unused files can put right. */
const NO_ROOM = ['full', 'too-many', 'too-many-families'];

/**
 * What `keep` answers, and, when it finds no room, what it answers once the
 * site's unused files are gone (sweepFiles). `keep` must have written
 * nothing when it answers an error.
 */
export async function sweptIfFull<T extends object>(
  db: D1Database,
  bucket: FileBucket,
  siteId: string,
  keep: () => Promise<T>
): Promise<T> {
  const first = await keep();
  if (!('error' in first) || !NO_ROOM.includes(String(first.error)))
    return first;
  await sweepFiles(db, bucket, siteId);
  return keep();
}
