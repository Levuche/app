// The rules of showcase pages (#565). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  showcaseState,
  hashShareToken,
  isShareCode,
  isShareToken,
  isShowcaseLinkToken,
  leftOutNames,
  leftOutOfShowcase,
  newShareCode,
  newShareToken,
  parseShowcaseKey,
  readShowcaseFor,
  showcaseKey,
  showcaseLinkPath,
  showcaseName,
  showcaseProfile,
  SHARE_CODE_LENGTH,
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
  assert.deepEqual(parseShowcaseKey('tiktok:maya'), {
    platform: 'tiktok',
    handle: 'maya',
  });
  assert.equal(parseShowcaseKey('myspace:maya'), null);
  assert.equal(parseShowcaseKey('instagram:bad name'), null);
  assert.equal(parseShowcaseKey('tiktok:bad name'), null);
  assert.equal(showcaseName(account), '@maya on Instagram');
});

test('a showcase can be for an account on any platform (leads, phase 2)', () => {
  const cases = [
    ['https://www.tiktok.com/@maya.makes', 'tiktok', 'maya.makes'],
    ['https://youtube.com/@MayaMakes', 'youtube', 'mayamakes'],
    ['https://x.com/maya_makes', 'x', 'maya_makes'],
    ['https://www.threads.net/@maya.makes', 'threads', 'maya.makes'],
    ['https://www.linkedin.com/in/maya-makes/', 'linkedin', 'in/maya-makes'],
    ['https://maya-makes.example/shop', 'website', 'maya-makes.example/shop'],
    ['hello@maya-makes.example', 'email', 'hello@maya-makes.example'],
  ] as const;
  for (const [typed, platform, handle] of cases) {
    const account = readShowcaseFor(typed);
    assert.deepEqual(account, { platform, handle }, typed);
    // What is stored reads back the same.
    assert.deepEqual(parseShowcaseKey(showcaseKey(account!)), account, typed);
  }
  // A bare name is Instagram, unless another platform is named.
  assert.deepEqual(readShowcaseFor('maya.makes', 'tiktok'), {
    platform: 'tiktok',
    handle: 'maya.makes',
  });
  assert.equal(
    showcaseName({ platform: 'tiktok', handle: 'maya.makes' }),
    '@maya.makes on TikTok'
  );
  assert.equal(
    showcaseName({ platform: 'website', handle: 'maya-makes.example' }),
    'maya-makes.example'
  );
  assert.equal(
    showcaseProfile({ platform: 'x', handle: 'maya_makes' }),
    'https://x.com/maya_makes'
  );
  assert.equal(readShowcaseFor('x'.repeat(200) + '.example'), null);
});

test('forms, contact cards, message buttons and selling are left out', () => {
  for (const type of [
    'form-section',
    'save-contact',
    'message-card',
    'featured-pack',
    'pack-row',
    'tip-jar',
    'service-card',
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

test('a showcase link’s code is 12 letters that read back without mix-ups', () => {
  const codes = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const code = newShareCode();
    assert.equal(code.length, SHARE_CODE_LENGTH);
    assert.match(code, /^[2-9a-hjkmnp-z]{12}$/);
    assert.ok(isShareCode(code) && isShowcaseLinkToken(code));
    codes.add(code);
  }
  // Random enough that 500 never meet.
  assert.equal(codes.size, 500);
  // Every letter turns up, none of 0, 1, i, l or o.
  const seen = new Set([...codes].join(''));
  assert.equal(seen.size, 31);
  for (const unclear of '01ilo') assert.ok(!seen.has(unclear), unclear);
  for (const bad of [
    '',
    'short',
    'k7p2qx9m4tab3',
    'K7P2QX9M4TAB',
    'k7p2qx9m4ta0',
  ])
    assert.ok(!isShareCode(bad), bad);
  // A link made before 18 Dec 2026 still opens its showcase.
  assert.ok(isShowcaseLinkToken(newShareToken()));
  assert.ok(!isShowcaseLinkToken('../etc/passwd'));
});

test('a showcase link starts with the page’s name, then its code', () => {
  assert.equal(
    showcaseLinkPath('k7p2qx9m4tab', 'maya-makes'),
    '/showcase/maya-makes/k7p2qx9m4tab'
  );
  // No name, or one that isn't a page name: the bare code, which works.
  for (const name of [null, undefined, '', 'Maya', '../x', '-maya', 'a/b'])
    assert.equal(
      showcaseLinkPath('k7p2qx9m4tab', name),
      '/showcase/k7p2qx9m4tab',
      String(name)
    );
  assert.ok(isPrivatePath(showcaseLinkPath('k7p2qx9m4tab', 'maya')));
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

test('a showcase’s state for the team’s table', () => {
  const now = '2026-12-08T00:00:00.000Z';
  const base = {
    claim: null,
    removedAt: null,
    status: 'unpublished',
    endsAt: '2026-12-30T00:00:00.000Z',
    paying: 0,
    openLinks: 0,
  };
  assert.equal(showcaseState(base, now), 'waiting');
  assert.equal(showcaseState({ ...base, openLinks: 2 }, now), 'shared');
  assert.equal(
    showcaseState({ ...base, paying: 1, openLinks: 1 }, now),
    'paying'
  );
  assert.equal(showcaseState({ ...base, endsAt: now }, now), 'ended');
  assert.equal(showcaseState({ ...base, status: 'paused' }, now), 'paused');
  assert.equal(showcaseState({ ...base, claim: {} }, now), 'claimed');
  // Permanent: never ended, whatever its end date says.
  assert.equal(
    showcaseState({ ...base, endsAt: now, permanent: true }, now),
    'permanent'
  );
  assert.equal(
    showcaseState({ ...base, status: 'paused', permanent: true }, now),
    'paused'
  );
  assert.equal(
    showcaseState({ ...base, removedAt: now, claim: {} }, now),
    'removed'
  );
});
