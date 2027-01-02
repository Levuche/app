/*
 * Looks at every file of a lesson for malware before a learner can open it
 * (docs/COURSES.md, "Files"): takes each off the queue, has the container
 * (container/, ClamAV) look at it, and writes what it found (checkFile in
 * src/lib/courses/file-check.ts). It fails closed: what couldn't be checked
 * stays shut, and after a day its creator is told to upload it again.
 *
 * An hourly look finds files that no message came for.
 */
import type {
  D1Database,
  DurableObjectNamespace,
  DurableObjectState,
  MessageBatch,
} from '@cloudflare/workers-types';
import {
  checkFile,
  type CourseBucket,
  giveUpChecking,
  type Scan,
  type Verdict,
} from '../../src/lib/courses/file-check.ts';
import { mediaJobs } from '../../src/lib/courses/media-store.ts';

export interface Env {
  DB: D1Database;
  FILES: CourseBucket;
  FILE_CHECKER: DurableObjectNamespace;
}

/** How long a file is tried again and again. */
export const GIVE_UP_HOURS = 24;
/** How old the lists of known malware may be before the team hears of it. */
export const OLD_LISTS_DAYS = 14;
/** How many containers share the work (max_instances in wrangler.jsonc). */
const CHECKERS = 2;

/** The container, one per Durable Object, reached on port 8080. */
export class FileChecker {
  private readonly ctx: DurableObjectState;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container) return new Response('No container', { status: 503 });
    if (!container.running) {
      // What is in a file can call nobody.
      container.start({ enableInternet: false });
      await container.setInactivityTimeout(10 * 60_000);
    }
    const port = container.getTcpPort(8080);
    // ClamAV reads its lists first, which takes a minute or two.
    for (let tries = 0; ; tries++) {
      try {
        const health = await port.fetch('http://container/health');
        if (health.ok) break;
        await health.body?.cancel();
      } catch {
        // Not started yet.
      }
      if (tries >= 240) return new Response('Not ready', { status: 503 });
      await new Promise((done) => setTimeout(done, 1000));
    }
    return port.fetch('http://container/check', {
      method: 'POST',
      body: request.body as never,
      headers: { 'X-File-Bytes': request.headers.get('X-File-Bytes') ?? '' },
    }) as unknown as Response;
  }
}

interface Answer {
  verdict?: unknown;
  sha256?: unknown;
  /** How old its lists are, in days. */
  listsDays?: unknown;
}

/** Has a container look at a file. Anything but a clear answer is `down`. */
export const scanWith =
  (checker: { fetch(request: Request): Promise<Response> }): Scan =>
  async (body, bytes): Promise<Verdict> => {
    try {
      const response = await checker.fetch(
        new Request('http://checker/check', {
          method: 'POST',
          body,
          headers: { 'X-File-Bytes': String(bytes) },
          // Node's fetch asks for it with a stream; Workers don't mind.
          duplex: 'half',
        } as RequestInit)
      );
      if (!response.ok) {
        await response.body?.cancel();
        return { is: 'down' };
      }
      const said = (await response.json()) as Answer;
      if (typeof said.listsDays === 'number' && said.listsDays > OLD_LISTS_DAYS)
        console.error(
          `CourseFileLists: the lists of known malware are ${Math.floor(said.listsDays)} days old. Run the "Course file checker" workflow.`
        );
      if (said.verdict === 'harmful') return { is: 'harmful' };
      if (said.verdict === 'unsure') return { is: 'unsure' };
      if (
        said.verdict === 'clean' &&
        typeof said.sha256 === 'string' &&
        /^[0-9a-f]{64}$/.test(said.sha256)
      )
        return { is: 'clean', sha256: said.sha256 };
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'The course file checker did not answer',
          error: error instanceof Error ? error.message : 'unknown',
        })
      );
    }
    return { is: 'down' };
  };

const aChecker = (env: Env) =>
  scanWith(
    env.FILE_CHECKER.get(
      env.FILE_CHECKER.idFromName(
        `checker-${Math.floor(Math.random() * CHECKERS)}`
      )
    ) as unknown as { fetch(request: Request): Promise<Response> }
  );

const parts = (env: Env, clock?: () => Date) => ({
  db: env.DB,
  bucket: env.FILES,
  clock,
});

/** The hourly look at files nobody has checked since they came. */
export async function lookForLost(
  env: Env,
  scan: Scan,
  now = new Date()
): Promise<{ checked: number; givenUp: number }> {
  const ago = (hours: number) =>
    new Date(now.getTime() - hours * 3_600_000).toISOString();
  const found = await mediaJobs(env.DB).unchecked(ago(0.5), 10);
  const result = { checked: 0, givenUp: 0 };
  for (const { id, createdAt } of found) {
    if (
      (await checkFile(
        parts(env, () => now),
        id,
        scan
      )) === 'done'
    )
      result.checked += 1;
    else if (createdAt < ago(GIVE_UP_HOURS)) {
      await giveUpChecking(
        parts(env, () => now),
        id
      );
      result.givenUp += 1;
    }
  }
  if (result.givenUp)
    console.error(
      `CourseFileChecks: gave up on ${result.givenUp} files after a day`
    );
  return result;
}

const worker = {
  async queue(
    batch: MessageBatch<{ id?: unknown }>,
    env: Env,
    _ctx?: unknown,
    scan: Scan = aChecker(env)
  ) {
    for (const message of batch.messages) {
      const id = message.body?.id;
      if (typeof id !== 'string') {
        message.ack();
        continue;
      }
      try {
        const outcome = await checkFile(parts(env), id, scan);
        if (outcome === 'done') message.ack();
        else message.retry({ delaySeconds: 60 });
      } catch (error) {
        console.error(
          JSON.stringify({
            message: 'A course file could not be checked',
            error: error instanceof Error ? error.message : 'unknown',
          })
        );
        message.retry({ delaySeconds: 60 });
      }
    }
  },
  async scheduled(_controller: unknown, env: Env) {
    const result = await lookForLost(env, aChecker(env));
    if (result.checked || result.givenUp)
      console.log(JSON.stringify({ message: 'Course files', ...result }));
  },
};

export default worker;
