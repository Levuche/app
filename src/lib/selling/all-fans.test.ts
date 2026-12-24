import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWaitingFans, type FansApi, readAllFans } from './all-fans.ts';

const id = (n: number) => n.toString(16).padStart(24, '0');
const PROGRAM = id(1);
const OTHER = id(2);

/** A program with `many` fans, newest first; every tenth one waits. */
const fansOf = (programId: string, many: number) =>
  Array.from({ length: many }, (_, n) => ({
    _id: `${programId}-${n}`,
    programId,
    status: (many - n) % 10 === 0 ? 'pending' : 'active',
    joinedAt: new Date(Date.UTC(2026, 0, 1) - n * 60_000).toISOString(),
    code: `FAN${n}`,
    totals: [{ currency: 'usd', pending: 1, approved: 0, paid: 0 }],
  }));

function api(
  programs: Record<string, ReturnType<typeof fansOf>>,
  asked: object[] = []
): FansApi {
  return {
    programs: async () => ({
      docs: Object.keys(programs).map((_id) => ({ _id, name: `P ${_id}` })),
    }),
    programAffiliates: async (_workspace, programId, query) => {
      asked.push(query);
      const { page = 1, limit, status } = query;
      const all = programs[programId]!.filter(
        (one) => !status || one.status === status
      );
      return {
        docs: all.slice((page - 1) * limit, page * limit),
        totalDocs: all.length,
        hasNextPage: page * limit < all.length,
      };
    },
  };
}

test('a program with more than one read of fans is read whole', async () => {
  const fans = await readAllFans(
    api({ [PROGRAM]: fansOf(PROGRAM, 250), [OTHER]: fansOf(OTHER, 3) }),
    'ws'
  );
  assert.equal(fans.length, 253);
  assert.equal(fans[0]!.status, 'pending');
  assert.ok(fans.some((fan) => fan.id === `${PROGRAM}-249`));
  assert.equal(fans.filter((fan) => fan.program === `P ${OTHER}`).length, 3);
});

test('a fan seen in two reads counts once', async () => {
  const [one, two] = fansOf(PROGRAM, 2);
  const fans = await readAllFans(
    {
      ...api({ [PROGRAM]: [] }),
      programAffiliates: async (_workspace, _program, { page }) =>
        page === 1
          ? { docs: [one, two], hasNextPage: true }
          : { docs: [two], hasNextPage: false },
    },
    'ws'
  );
  assert.equal(fans.length, 2);
});

test('it stops, whatever is said to be left', async () => {
  let reads = 0;
  await readAllFans(
    {
      ...api({ [PROGRAM]: [] }),
      programAffiliates: async () => {
        reads += 1;
        return { docs: [], hasNextPage: true };
      },
    },
    'ws'
  );
  assert.equal(reads, 100);
});

test('those waiting are counted with one small read for each program', async () => {
  const asked: object[] = [];
  const count = await countWaitingFans(
    api({ [PROGRAM]: fansOf(PROGRAM, 250), [OTHER]: fansOf(OTHER, 20) }, asked),
    'ws'
  );
  assert.equal(count, 27);
  assert.deepEqual(asked, [
    { limit: 1, status: 'pending' },
    { limit: 1, status: 'pending' },
  ]);
});
