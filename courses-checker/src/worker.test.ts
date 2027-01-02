// The course file checker's queue and its hourly look, with a stand-in for
// the container: the container itself is tested in container/test_server.py
// against a made-up ClamAV. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type Scan,
  standInScan,
  type Verdict,
} from '../../src/lib/courses/file-check.ts';
import {
  courseFileKey,
  courseUploadKey,
} from '../../src/lib/courses/media-store.ts';
import { madeUpBucket } from '../../src/test/course-files.ts';
import { courseWorld, day, type Shop } from '../../src/test/course-world.ts';
import worker, { type Env, lookForLost, scanWith } from './worker.ts';

let world: Awaited<ReturnType<typeof courseWorld>>;
let shop: Shop;
let bucket = madeUpBucket();
let env: Env;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world.close());
beforeEach(() => {
  world.at(day(0));
  bucket = madeUpBucket();
  env = { DB: world.env.DB, FILES: bucket, FILE_CHECKER: null as never };
});

const FILE = new TextEncoder().encode('%PDF-1.7 made up');
/** A file that is here and waits to be checked. */
async function waiting(bytes = FILE) {
  const id = crypto.randomUUID();
  await shop.media.add({
    id,
    kind: 'pdf',
    store: 'r2',
    storeKey: courseFileKey(id),
    fileName: 'made-up.pdf',
    mime: 'application/pdf',
    bytes: bytes.length,
    by: 'user-1',
  });
  await world.mediaJobs.update(id, { state: 'ready' });
  await bucket.put(courseUploadKey(id), bytes);
  return id;
}
/** Hands the queue one message, and says what became of it. */
async function give(body: object, scan: Scan) {
  let became = '';
  await worker.queue(
    {
      messages: [
        {
          body,
          attempts: 1,
          ack: () => (became = 'ack'),
          retry: () => (became = 'retry'),
        },
      ],
    } as never,
    env,
    undefined,
    scan
  );
  return became;
}
const says =
  (verdict: Verdict): Scan =>
  async (body) => {
    await body.cancel();
    return verdict;
  };
const now = async (id: string) => {
  const media = (await shop.media.get(id))!;
  return [media.state, media.check, media.failReason];
};

test('a clean file is opened up, and the same message again does nothing', async () => {
  const id = await waiting();
  assert.equal(await give({ id }, standInScan), 'ack');
  assert.deepEqual(await now(id), ['ready', 'clear', null]);
  assert.deepEqual([...bucket.kept.keys()], [courseFileKey(id)]);
  assert.equal(await give({ id }, says({ is: 'harmful' })), 'ack');
  assert.deepEqual(await now(id), ['ready', 'clear', null]);
});

test('a harmful file is deleted, and one nobody can look into', async () => {
  const [bad, locked] = [await waiting(), await waiting()];
  assert.equal(await give({ id: bad }, says({ is: 'harmful' })), 'ack');
  assert.deepEqual(await now(bad), ['failed', 'blocked', 'malware']);
  assert.equal(await give({ id: locked }, says({ is: 'unsure' })), 'ack');
  assert.deepEqual(await now(locked), ['failed', 'waiting', 'check-failed']);
  assert.equal(bucket.kept.size, 0);
});

test('while the checker is down the file stays shut and is tried again', async () => {
  const id = await waiting();
  assert.equal(await give({ id }, says({ is: 'down' })), 'retry');
  const broken: Scan = async () => {
    throw new Error('made up');
  };
  assert.equal(await give({ id }, broken), 'retry');
  assert.deepEqual(await now(id), ['ready', 'waiting', null]);
  assert.ok(!bucket.kept.has(courseFileKey(id)));
});

test('a message about nothing, or about a removed file, goes', async () => {
  assert.equal(await give({}, standInScan), 'ack');
  assert.equal(await give({ id: 'nobody' }, standInScan), 'ack');
  const id = await waiting();
  shop.good(await shop.media.remove(id));
  assert.equal(await give({ id }, standInScan), 'ack');
  assert.ok(!bucket.kept.has(courseFileKey(id)));
});

test('each hour files no message came for are checked, and after a day given up', async () => {
  const at = (hours: number) =>
    new Date(Date.parse(day(0)) + hours * 3_600_000);
  const [fine, never] = [await waiting(), await waiting()];
  assert.equal((await lookForLost(env, standInScan, at(0.1))).checked, 0);
  await give({ id: fine }, standInScan);
  const down = says({ is: 'down' });
  assert.equal((await lookForLost(env, down, at(2))).givenUp, 0);
  assert.deepEqual(await now(never), ['ready', 'waiting', null]);
  assert.ok((await lookForLost(env, down, at(25))).givenUp >= 1);
  assert.deepEqual(await now(never), ['failed', 'waiting', 'check-failed']);
  const lost = await waiting();
  assert.equal((await lookForLost(env, standInScan, at(1))).checked, 1);
  assert.deepEqual(await now(lost), ['ready', 'clear', null]);
});

test('only a clear answer of the container counts', async () => {
  const ask = async (answer: () => Response | Promise<Response>) => {
    let bytes = '';
    const verdict = await scanWith({
      fetch: async (request) => {
        bytes = request.headers.get('X-File-Bytes')!;
        await request.arrayBuffer();
        return answer();
      },
    })(new Response(FILE).body!, FILE.length);
    assert.equal(bytes, String(FILE.length));
    return verdict;
  };
  const sha256 = 'a'.repeat(64);
  const say = (body: object, status = 200) =>
    ask(() => Response.json(body, { status }));
  assert.deepEqual(await say({ verdict: 'clean', sha256 }), {
    is: 'clean',
    sha256,
  });
  assert.deepEqual(await say({ verdict: 'harmful' }), { is: 'harmful' });
  assert.deepEqual(await say({ verdict: 'unsure' }), { is: 'unsure' });
  for (const body of [{}, { verdict: 'fine' }, { verdict: 'clean' }])
    assert.deepEqual(await say(body), { is: 'down' });
  assert.deepEqual(await say({ verdict: 'clean', sha256 }, 503), {
    is: 'down',
  });
  const errors: unknown[] = [];
  const real = console.error;
  console.error = (said) => void errors.push(said);
  try {
    assert.deepEqual(await ask(() => Promise.reject(new Error('gone'))), {
      is: 'down',
    });
    await say({ verdict: 'clean', sha256, listsDays: 3 });
    assert.equal(errors.length, 1);
    await say({ verdict: 'clean', sha256, listsDays: 20.4 });
    assert.match(String(errors[1]), /^CourseFileLists: .* 20 days old/);
  } finally {
    console.error = real;
  }
});
