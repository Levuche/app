// upload_picture (docs/AGENTS.md): copies a picture from a public web
// address into the site's own pictures, so a section can show it. It takes
// the same road as a link card's picture (#5): only an address the server
// may fetch (canFetchLink), at most MAX_PICTURE_BYTES, kept by keepPicture,
// which checks what the bytes are and takes camera and location data out.
// The agent then puts the answer's address in a picture setting.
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
  type AgentContext,
  agentActor,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';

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
  title: 'Copy a picture to the page',
  description: `Copies a picture from a public web address into the site's own pictures, and gives back its Levuche address for a picture setting. JPEG, PNG or WebP, at most ${megabytes(MAX_PICTURE_BYTES)} and ${MAX_SIDE} pixels a side; camera and location data are taken out. Use only a picture the creator owns or may use. Send the same request_key again after a dropped connection to get the same picture.`,
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      url: {
        type: 'string',
        description: 'The picture’s public http or https address.',
        maxLength: 2000,
      },
      request_key: {
        type: 'string',
        description:
          'Your own id for this upload (1 to 100 letters, digits, - or _). The same key answers with the same picture.',
        pattern: '^[A-Za-z0-9_-]{1,100}$',
      },
    },
    required: ['site_id', 'url', 'request_key'],
    additionalProperties: false,
  },
  // It fetches from the open web, and calling it twice with one key is safe.
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, url, request_key } = inputOf(input, [
      'site_id',
      'url',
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
    if (typeof url !== 'string' || url.length > 2000 || !canFetchLink(url))
      throw new McpToolError(
        'Levuche can only copy a picture from a public http or https address.',
        { code: 'invalid_arguments' }
      );
    const site = await openSite(ctx, site_id, true);
    const { db, files } = ctx.custom;
    if (!files)
      throw new McpToolError('Pictures can’t be kept here right now.', {
        code: 'not_available',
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
    if (await linkReadsUsedUp(actor.userId))
      throw new McpToolError(
        'Too many pictures and links read at once. Wait a minute and try again.',
        { code: 'rate_limited', details: { retry_after_seconds: 60 } }
      );
    const bytes = await fetchLinkPicture(url, MAX_PICTURE_BYTES);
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
