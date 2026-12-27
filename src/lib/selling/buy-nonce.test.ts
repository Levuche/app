// The mark a buy form carries, and the key a press is known by.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  newNonce,
  NONCE_FIELD,
  NONCE_MS,
  pressKey,
  readNonce,
} from './buy-nonce.ts';

const TOKEN = 'org1:secret';
const NOW = Date.UTC(2026, 11, 26, 9);

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};
const FIELDS = {
  name: 'Ana',
  email: 'ana@example.com',
  amount: '5',
  slot: '2027-01-01T10:00:00.000Z',
  'q.message': 'Thanks!',
};

test('a form’s mark is ours, its own, and says when it was drawn', async () => {
  const nonce = await newNonce(TOKEN, NOW);
  assert.match(nonce, /^[a-z0-9]+\.[0-9a-f]{32}\.[0-9a-f]{32}$/);
  assert.notEqual(nonce, await newNonce(TOKEN, NOW));
  assert.doesNotMatch(nonce, /secret|org1/);
  assert.deepEqual(await readNonce(TOKEN, nonce, NOW), { nonce, round: 0 });
  assert.equal(
    (await readNonce(TOKEN, nonce, NOW + NONCE_MS - 1))?.round,
    0,
    'fresh for 25 minutes'
  );
  assert.equal((await readNonce(TOKEN, nonce, NOW + NONCE_MS))?.round, 1);
  assert.equal((await readNonce(TOKEN, nonce, NOW + 2 * NONCE_MS))?.round, 2);
});

test('a mark that isn’t ours, was changed, or is missing is none', async () => {
  const nonce = await newNonce(TOKEN, NOW);
  const [at, own, signed] = nonce.split('.');
  const later = (NOW + NONCE_MS).toString(36);
  for (const wrong of [
    null,
    '',
    'made-up',
    `${later}.${own}.${signed}`,
    `${at}.${'0'.repeat(32)}.${signed}`,
    `${at}.${own}.${'0'.repeat(32)}`,
    `${at}.${own}`,
    `${nonce}.more`,
    ` ${nonce}`,
    nonce.toUpperCase(),
  ])
    assert.equal(await readNonce(TOKEN, wrong, NOW), null, String(wrong));
  // The Worker's key was replaced: the form is only drawn once more.
  assert.equal(await readNonce('org1:another', nonce, NOW), null);
});

test('the same press has one key, whatever order its fields come in', async () => {
  const mark = (await readNonce(TOKEN, await newNonce(TOKEN, NOW), NOW))!;
  const key = await pressKey(mark, formOf(FIELDS), { itemId: 'i1' });
  assert.match(key, /^buy-[0-9a-f]{48}$/);
  const turned = Object.fromEntries(Object.entries(FIELDS).reverse());
  assert.equal(
    await pressKey(mark, formOf(turned), { itemId: 'i1' }),
    key,
    'order'
  );
  // As it comes back from the browser: trimmed, one kind of line break, and
  // the mark itself never counts.
  assert.equal(
    await pressKey(
      mark,
      formOf({ ...FIELDS, name: ' Ana ', [NONCE_FIELD]: mark.nonce }),
      { itemId: 'i1' }
    ),
    key
  );
  assert.equal(
    await pressKey(mark, formOf({ ...FIELDS, q: 'a\r\nb' }), {}),
    await pressKey(mark, formOf({ ...FIELDS, q: 'a\nb' }), {})
  );
});

test('anything changed is another press', async () => {
  const mark = (await readNonce(TOKEN, await newNonce(TOKEN, NOW), NOW))!;
  const keys = new Set([await pressKey(mark, formOf(FIELDS), { itemId: 'i' })]);
  const changes: Record<string, string>[] = [
    { name: 'Anna' },
    { email: 'anna@example.com' },
    { amount: '6' },
    { slot: '2027-01-01T11:00:00.000Z' },
    { 'q.message': 'Thanks a lot!' },
    { newsConsent: 'yes' },
  ];
  for (const change of changes)
    keys.add(
      await pressKey(mark, formOf({ ...FIELDS, ...change }), { itemId: 'i' })
    );
  // Another product, another form, and the same form after its 25 minutes.
  keys.add(await pressKey(mark, formOf(FIELDS), { itemId: 'j' }));
  const other = (await readNonce(TOKEN, await newNonce(TOKEN, NOW), NOW))!;
  keys.add(await pressKey(other, formOf(FIELDS), { itemId: 'i' }));
  keys.add(
    await pressKey({ ...mark, round: 1 }, formOf(FIELDS), { itemId: 'i' })
  );
  assert.equal(keys.size, changes.length + 4);
  // A field can't pass for two, or for the end of another.
  assert.notEqual(
    await pressKey(mark, formOf({ a: 'b', c: 'd' }), {}),
    await pressKey(mark, formOf({ a: 'b","c":"d' }), {})
  );
});
