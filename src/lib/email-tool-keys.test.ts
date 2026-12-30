// How an email tool's key is kept: sealed, for one row of one page, under the
// environment's own token. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openKey, sealKey, sealSecret } from './email-tool-keys.ts';

const SECRET = 'org:made-up-token';
const ROW = { id: 'row-1', siteId: 'site-1' };
const KEY = 'pk_made_up_0000';

test('a sealed key opens only with its token, in its own row and page', async () => {
  const sealed = await sealKey(SECRET, ROW, KEY);
  assert.equal(await openKey(SECRET, ROW, sealed), KEY);
  assert.equal(await openKey('org:another-token', ROW, sealed), null);
  assert.equal(await openKey(SECRET, { ...ROW, id: 'row-2' }, sealed), null);
  assert.equal(
    await openKey(SECRET, { ...ROW, siteId: 'site-2' }, sealed),
    null
  );
});

test('the key can’t be read off what’s kept, and is never kept the same way twice', async () => {
  const [one, two] = [
    await sealKey(SECRET, ROW, KEY),
    await sealKey(SECRET, ROW, KEY),
  ];
  assert.notEqual(one, two);
  for (const sealed of [one, two]) {
    assert.ok(!sealed.includes(KEY));
    assert.ok(!atob(sealed.split('.')[2]).includes(KEY));
    assert.equal(atob(sealed.split('.')[1]).length, 12);
  }
});

test('one that was changed doesn’t open, and never throws', async () => {
  const sealed = await sealKey(SECRET, ROW, KEY);
  const [version, iv, data] = sealed.split('.');
  const turned = (text: string) =>
    (text[0] === 'A' ? 'B' : 'A') + text.slice(1);
  for (const bad of [
    '',
    'v1',
    KEY,
    `v2.${iv}.${data}`,
    `${version}.${turned(iv)}.${data}`,
    `${version}.${iv}.${turned(data)}`,
    `${version}.${iv}.${data.slice(0, 8)}`,
    `${version}.${iv}.***`,
    `${sealed}.more`,
  ])
    assert.equal(await openKey(SECRET, ROW, bad), null, bad);
});

test('without the token nothing can be sealed', () => {
  assert.equal(sealSecret({}), null);
  assert.equal(sealSecret({ BUILDBASE_API_TOKEN: '  ' }), null);
  assert.equal(sealSecret({ BUILDBASE_API_TOKEN: ` ${SECRET} ` }), SECRET);
});
