/*
 * The fonts checker (app#1145): a Worker that takes each font upload off
 * the FONT_QUEUE queue, has the container (container/, OTS and fontTools)
 * check it and make it a WOFF2, and keeps it for the page as the app would
 * (processFontUpload in src/lib/font-uploads.ts), or says why it can't.
 *
 * Fonts are checked in a container because a font file is code a browser
 * runs: OTS is the sanitiser Chrome and Firefox use, and it isn't written
 * in JavaScript. The container has no internet and is started only when
 * there are fonts to check, then sleeps.
 */
import type {
  D1Database,
  DurableObjectNamespace,
  DurableObjectState,
  MessageBatch,
} from '@cloudflare/workers-types';
import type { FileBucket } from '../../src/lib/files.ts';
import { fontUploadKey, withPublicFonts } from '../../src/lib/files.ts';
import {
  type FontUploadReason,
  processFontUpload,
  refuseFontUpload,
} from '../../src/lib/font-uploads.ts';

export interface Env {
  DB: D1Database;
  FILES: FileBucket;
  /** The fonts.levuche.page bucket, as on the app (app#1148), if bound. */
  PUBLIC_FONTS?: FileBucket;
  FONT_CHECKER: DurableObjectNamespace;
}

/** The files bucket, keeping fonts on fonts.levuche.page too where bound. */
const filesOf = (env: Env) =>
  env.PUBLIC_FONTS ? withPublicFonts(env.FILES, env.PUBLIC_FONTS) : env.FILES;

/** How many tries a font gets before it's kept as it was sent. */
export const CHECK_TRIES = 3;

/** The reasons the container can give, as the app knows them. */
const REASONS = new Set<FontUploadReason>([
  'broken',
  'restricted',
  'wrong-type',
  'too-big',
]);

/** The container, one per Durable Object, reached on port 8080. */
export class FontChecker {
  private readonly ctx: DurableObjectState;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container) return new Response('No container', { status: 503 });
    if (!container.running) {
      container.start({ enableInternet: false });
      // A few minutes with nothing to check and it sleeps.
      await container.setInactivityTimeout(5 * 60_000);
    }
    const port = container.getTcpPort(8080);
    // It takes a moment to start: ask until it answers.
    for (let tries = 0; ; tries++) {
      try {
        const health = await port.fetch('http://container/health');
        if (health.ok) break;
      } catch (error) {
        if (tries >= 30) throw error;
      }
      await new Promise((done) => setTimeout(done, 500));
    }
    return port.fetch('http://container/check', {
      method: 'POST',
      body: await request.arrayBuffer(),
      headers: { 'Content-Type': 'application/octet-stream' },
    }) as unknown as Response;
  }
}

/** What the container made of a font. */
export type Checked =
  { bytes: Uint8Array } | { reason: FontUploadReason } | { failed: true };

/** Sends a font to a container and reads its answer. */
export async function askChecker(
  checker: { fetch(request: Request): Promise<Response> },
  bytes: Uint8Array
): Promise<Checked> {
  try {
    const answer = await checker.fetch(
      new Request('http://checker/check', {
        method: 'POST',
        body: bytes as Uint8Array<ArrayBuffer>,
      })
    );
    if (answer.ok) return { bytes: new Uint8Array(await answer.arrayBuffer()) };
    if (answer.status === 422) {
      const { reason } = (await answer.json()) as { reason?: string };
      if (REASONS.has(reason as FontUploadReason))
        return { reason: reason as FontUploadReason };
    }
  } catch {
    // Treated as a failed try below.
  }
  return { failed: true };
}

/**
 * Checks one upload: the container's WOFF2 is kept, a refusal is passed on,
 * and when the container can't answer the message is tried again, up to
 * CHECK_TRIES, after which the font is kept as it was sent (processFontUpload
 * still reads and checks its tables), so the creator always gets an answer.
 */
export async function checkUpload(
  env: Env,
  id: string,
  attempt: number,
  checker = env.FONT_CHECKER.get(
    env.FONT_CHECKER.idFromName(`checker-${Math.floor(Math.random() * 3)}`)
  ) as unknown as { fetch(request: Request): Promise<Response> }
): Promise<'done' | 'retry'> {
  const file = await env.FILES.get(fontUploadKey(id));
  if (!file) {
    await processFontUpload(env.DB, filesOf(env), id);
    return 'done';
  }
  const sent = new Uint8Array(await new Response(file.body).arrayBuffer());
  const checked = await askChecker(checker, sent);
  if ('bytes' in checked) {
    await processFontUpload(env.DB, filesOf(env), id, {
      bytes: checked.bytes,
      format: 'woff2',
    });
    return 'done';
  }
  if ('reason' in checked) {
    await env.FILES.delete(fontUploadKey(id));
    await refuseFontUpload(env.DB, id, checked.reason);
    return 'done';
  }
  if (attempt < CHECK_TRIES) return 'retry';
  await processFontUpload(env.DB, filesOf(env), id);
  return 'done';
}

const worker = {
  async queue(batch: MessageBatch<{ id?: unknown }>, env: Env) {
    for (const message of batch.messages) {
      const id = message.body?.id;
      if (typeof id !== 'string') {
        message.ack();
        continue;
      }
      const outcome = await checkUpload(env, id, message.attempts);
      if (outcome === 'retry') message.retry({ delaySeconds: 10 });
      else message.ack();
    }
  },
};

export default worker;
