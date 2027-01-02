// upload_picture (docs/AGENTS.md): keeps a picture in the site's own
// pictures, so a section can show it. The agent sends the picture's file
// itself (data, as base64) or a public web address to copy it from; an
// address takes the same road as a link card's picture (#5): only one the
// server may fetch (canFetchLink). Either way it is at most
// MAX_PICTURE_BYTES and kept by keepPicture, which checks what the bytes
// are and takes camera and location data out. The agent then puts the
// answer's address in a picture setting.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import {
  fileUrl,
  type FinishResult,
  KEEP_UNUSED_MINUTES,
  keepPicture,
  type StoredFile,
} from '../files.ts';
import { canFetchLink, fetchLinkPicture } from '../link-details.ts';
import {
  MAX_PICTURE_BYTES,
  MAX_SIDE,
  megabytes,
  SITE_STORAGE_BYTES,
} from '../pictures.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import { appUrl } from '../site.ts';
import {
  agentActor,
  type AgentContext,
  inputOf,
  openDraft,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** The longest base64 a picture of MAX_PICTURE_BYTES takes, with room. */
const MAX_DATA = Math.ceil(MAX_PICTURE_BYTES / 3) * 4 + 100;

/**
 * The bytes of a picture an agent sent as base64, with or without a
 * `data:image/...;base64,` start and line breaks, or null when it isn't
 * base64.
 */
export function pictureBytes(data: string): Uint8Array | null {
  const body = data.replace(/^data:[\w/+.-]+;base64,/, '').replace(/\s+/g, '');
  if (!body || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(body)) return null;
  try {
    const text = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Why a picture wasn't kept, for the agent to fix. */
const REFUSED: Record<
  Exclude<FinishResult, { file: StoredFile }>['error'],
  string
> = {
  expired: 'The picture couldn’t be kept. Try again.',
  'wrong-type': 'That address isn’t a JPEG, PNG or WebP picture.',
  'too-big': `The picture is bigger than ${megabytes(MAX_PICTURE_BYTES)}.`,
  'too-large': `The picture is wider or taller than ${MAX_SIDE} pixels.`,
  broken: 'The picture’s file is broken.',
  // Only a clip can be too long; a picture never is.
  'too-long': 'That address isn’t a JPEG, PNG or WebP picture.',
  full: `The site’s pictures are using all of its ${megabytes(SITE_STORAGE_BYTES)}. The creator can remove some in Levuche.`,
};

const answer = (
  file: Pick<StoredFile, 'id' | 'type' | 'width' | 'height'>
) => ({
  picture: {
    address: fileUrl(appUrl, file.id),
    type: file.type,
    width: file.width,
    height: file.height,
  },
  next: `Put address in a picture setting with add_section or update_section within ${KEEP_UNUSED_MINUTES} minutes, or it may be removed.`,
});

export const uploadPicture = defineMcpTool<never, AgentContext>({
  name: 'upload_picture',
  title: 'Add a picture to the page',
  description: describeTool(
    'Adds a picture to the site’s own pictures, ready to go in a section. Only for pictures the creator owns or has the right to use.',
    'Levuche doesn’t ask first, because visitors don’t see it until it is in a section and the site is published.',
    `answers its Levuche address for a picture setting. Send the picture’s file as data (base64), or a public web address as url to copy it from: one of the two. JPEG, PNG or WebP, at most ${megabytes(MAX_PICTURE_BYTES)} and ${MAX_SIDE} pixels a side; camera and location data are taken out. The same request_key sent again answers with the same picture, never a second one. A font is added with upload_font, and a file buyers get with upload_product_file.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      url: {
        type: 'string',
        description:
          'The picture’s public http or https address, to copy it from. Leave out when you send data.',
        maxLength: 2000,
      },
      data: {
        type: 'string',
        description:
          'The picture’s file as base64 (a data:image/...;base64, start is fine). Leave out when you send url.',
        maxLength: MAX_DATA,
      },
      request_key: {
        type: 'string',
        description:
          'Your own id for this upload (1 to 100 letters, digits, - or _). The same key answers with the same picture.',
        pattern: '^[A-Za-z0-9_-]{1,100}$',
      },
    },
    required: ['site_id', 'request_key'],
    additionalProperties: false,
  },
  // It may fetch from the open web, and calling it twice with one key is safe.
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, url, data, request_key } = inputOf(input, [
      'site_id',
      'url',
      'data',
      'request_key',
    ]);
    if (
      typeof request_key !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(request_key)
    )
      throw new McpToolError(
        'request_key is 1 to 100 letters, digits, - or _.',
        { code: 'invalid_arguments' }
      );
    if ((url === undefined) === (data === undefined))
      throw new McpToolError(
        'Send the picture as data (base64) or as url, one of the two.',
        { code: 'invalid_arguments' }
      );
    let sent: Uint8Array | null = null;
    if (data !== undefined) {
      if (typeof data !== 'string' || data.length > MAX_DATA)
        throw new McpToolError(
          `data is the picture’s file as base64, at most ${megabytes(MAX_PICTURE_BYTES)}.`,
          { code: 'invalid_arguments' }
        );
      sent = pictureBytes(data);
      if (!sent)
        throw new McpToolError('data isn’t base64.', {
          code: 'invalid_arguments',
        });
    } else if (
      typeof url !== 'string' ||
      url.length > 2000 ||
      !canFetchLink(url)
    )
      throw new McpToolError(
        'Levuche can only copy a picture from a public http or https address.',
        { code: 'invalid_arguments' }
      );
    const site = await openDraft(ctx, site_id);
    const { db, files } = ctx.custom;
    if (!files)
      throw new McpToolError('Pictures can’t be kept here right now.', {
        code: 'not_available',
        status: 503,
      });

    // The same key again: the picture it kept, while the site still has it
    // (the join drops one swept since).
    const before = await db
      .prepare(
        `SELECT f.id, f.type, f.width, f.height FROM agent_uploads a
         JOIN files f ON f.id = a.file_id AND f.site_id = a.site_id
         WHERE a.site_id = ?1 AND a.request_key = ?2`
      )
      .bind(site.site.id, request_key)
      .first<Pick<StoredFile, 'id' | 'type' | 'width' | 'height'>>();
    if (before) return answer(before);

    const actor = agentActor(ctx);
    let bytes = sent;
    if (!bytes) {
      if (await linkReadsUsedUp(actor.userId))
        throw new McpToolError(
          'Too many pictures and links read at once. Wait a minute and try again.',
          { code: 'rate_limited', details: { retry_after_seconds: 60 } }
        );
      bytes = await fetchLinkPicture(url as string, MAX_PICTURE_BYTES);
    }
    if (!bytes)
      throw new McpToolError(
        `No picture could be read at that address, or it is bigger than ${megabytes(MAX_PICTURE_BYTES)}.`,
        { code: 'fetch_failed' }
      );
    const kept = await keepPicture(db, files, {
      siteId: site.site.id,
      by: actor.userId,
      bytes,
    });
    if ('error' in kept)
      throw new McpToolError(REFUSED[kept.error], {
        code: kept.error === 'full' ? 'storage_full' : 'invalid_picture',
      });
    await db
      .prepare(
        `INSERT INTO agent_uploads (site_id, request_key, file_id, user_id)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (site_id, request_key) DO UPDATE SET
           file_id = excluded.file_id, user_id = excluded.user_id,
           created_at = excluded.created_at`
      )
      .bind(site.site.id, request_key, kept.file.id, actor.userId)
      .run();
    return answer(kept.file);
  },
});
