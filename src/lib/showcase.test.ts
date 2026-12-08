// The rules of showcase pages (#565). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hashShareToken,
  isShareToken,
  leftOutNames,
  leftOutOfShowcase,
  newShareToken,
  parseShowcaseKey,
  readShowcaseFor,
  showcaseKey,
  showcaseName,
} from './showcase.ts';
import { isPrivatePath } from './private-paths.ts';

test('an Instagram account is read from @name, a name or a profile link', () => {
  for (const typed of [
    '@Maya.Makes',
    'maya.makes',
    ' https://www.instagram.com/maya.makes/ ',
    'instagram.com/maya.makes?igsh=abc',
  ])
    assert.deepEqual(readShowcaseFor(typed), {
      platform: 'instagram',
      handle: 'maya.makes',
    });
  for (const typed of [
    '',
    '@',
    '.maya',
    'maya.',
    'ma..ya',
    'a'.repeat(31),
    'maya!',
    42,
  ])
    assert.equal(readShowcaseFor(typed), null, String(typed));
});

test('the stored account reads back, and nothing else does', () => {
  const account = { platform: 'instagram', handle: 'maya' } as const;
  assert.equal(showcaseKey(account), 'instagram:maya');
  assert.deepEqual(parseShowcaseKey('instagram:maya'), account);
  assert.equal(parseShowcaseKey(null), null);
  assert.equal(parseShowcaseKey('tiktok:maya'), null);
  assert.equal(parseShowcaseKey('instagram:bad name'), null);
  assert.equal(showcaseName(account), '@maya on Instagram');
});

test('forms, contact cards, message buttons and selling are left out', () => {
  for (const type of [
    'form-section',
    'save-contact',
    'message-card',
    'featured-pack',
    'pack-row',
  ])
    assert.ok(leftOutOfShowcase(type), type);
  for (const type of [
    'creator-header',
    'link-list',
    'instagram-post',
    'booking-card',
  ])
    assert.ok(!leftOutOfShowcase(type), type);
  assert.deepEqual(
    leftOutNames([
      { type: 'link-list' },
      { type: 'form-section' },
      { type: 'featured-pack' },
      { type: 'form-section' },
    ]),
    ['Form', 'Selling']
  );
});

test('a share token is 64 letters and digits, and only its hash is kept', async () => {
  const token = newShareToken();
  assert.ok(isShareToken(token));
  assert.notEqual(token, newShareToken());
  assert.ok(!isShareToken('short'));
  assert.ok(!isShareToken(token.toUpperCase()));
  const hash = await hashShareToken(token);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await hashShareToken(token));
  assert.notEqual(hash, token);
});

test('the preview and share links are the quiet pages', () => {
  assert.ok(isPrivatePath('/showcase/abc'));
  assert.ok(isPrivatePath('/draft/abc/privacy'));
  for (const path of ['/', '/sites/1', '/staff/showcases', '/showcases', null])
    assert.ok(!isPrivatePath(path), String(path));
});
