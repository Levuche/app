// The social card's follow button and its settings for now (#260). Run
// with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { blockPanel, blockProblems, readyProps } = await import('./blocks.ts');

test('a card with nowhere to send visitors needs a fix', () => {
  assert.deepEqual(blockProblems('social-card', { platform: 'instagram' }), [
    'Add your Instagram username or the profile’s address, so the button has somewhere to go.',
  ]);
  assert.deepEqual(
    blockProblems('social-card', {
      platform: 'instagram',
      handle: 'bad handle with spaces',
    }),
    [
      '“bad handle with spaces” isn’t a username Levuche can turn into a link to Instagram. Use the username as it is in your Instagram address, or add the profile’s address.',
    ]
  );
  for (const [platform, name] of [
    ['discord', 'Discord'],
    ['spotify', 'Spotify'],
  ])
    assert.deepEqual(
      blockProblems('social-card', { platform, handle: 'riya' }),
      [
        `Add the address of your ${name} profile. ${name} needs the full address, not only a username.`,
      ]
    );
});

test('a username or an address of its own is enough', () => {
  for (const props of [
    { platform: 'instagram', handle: '@riya.bakes' },
    { platform: 'tiktok', handle: 'riya_bakes' },
    { platform: 'discord', href: 'https://discord.gg/riya' },
    {
      platform: 'spotify',
      href: 'https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF',
    },
    // A bad username with a good address: the button uses the address.
    {
      platform: 'instagram',
      handle: 'bad handle',
      href: 'https://www.instagram.com/riya.bakes',
    },
  ])
    assert.deepEqual(blockProblems('social-card', props), [], props.platform);
  // A typed address that won't open says so once, as any link does.
  assert.equal(
    blockProblems('social-card', { platform: 'discord', href: 'discord.gg/x' })
      .length,
    1
  );
  // The platform still to pick says only that.
  assert.deepEqual(blockProblems('social-card', {}), ['Fill in where.']);
});

test('latest posts aren’t offered until Levuche fetches them', () => {
  const panel = blockPanel('social-card');
  const names = panel?.settings.map((field) => field.name) ?? [];
  assert.ok(!names.includes('postLimit'));
  assert.ok(!names.includes('postRatio'));
  // The large size says only what it can show: the creator's own pictures.
  assert.ok(names.includes('pictures'));
  const tile = panel?.settings.find((field) => field.name === 'tile');
  assert.equal(
    tile?.type === 'choice' ? tile.optionLabels?.['2x2'] : undefined,
    'Large, with your pictures'
  );
  // Saved before this, they're left out of the page as any unknown setting.
  assert.equal(
    readyProps('social-card', {
      platform: 'x',
      handle: 'riya',
      postLimit: 4,
    }).props.postLimit,
    undefined
  );
});
