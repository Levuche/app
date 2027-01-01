// The players a creator can press play on in the editor, and the app's
// policy that lets them load (#1191). Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../test/load-ui.ts';
import { EDITOR_PLAYER_ORIGINS } from './editor-players.ts';

const { EMBED_SERVICES, IN_PAGE_PLAYER_ORIGINS, embedFor, youtubeId } =
  await import('@levuche/ui');

/** One link a creator might paste for each player ui knows. */
const SAMPLES: Record<(typeof EMBED_SERVICES)[number], string> = {
  youtube: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  spotify: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
  tiktok: 'https://www.tiktok.com/@levuche/video/7106594312292453675',
  instagram: 'https://www.instagram.com/p/CgXUaV6Lq4M/',
  vimeo: 'https://vimeo.com/76979871',
  soundcloud: 'https://soundcloud.com/levuche/first-song',
  loom: 'https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184',
  applemusic: 'https://music.apple.com/us/album/1440857781',
  deezer: 'https://www.deezer.com/track/3135556',
  amazonmusic: 'https://music.amazon.co.uk/albums/B0ABCDEFGH',
  applepodcasts: 'https://podcasts.apple.com/us/podcast/the-show/id1200361736',
  twitch: 'https://www.twitch.tv/videos/1234567890',
  x: 'https://x.com/levuche/status/1700000000000000000',
  threads: 'https://www.threads.com/@levuche/post/C9abcDEFghi',
};

test('every player ui knows may load in the editor (#1191)', () => {
  assert.deepEqual(
    Object.keys(SAMPLES).sort(),
    [...EMBED_SERVICES].sort(),
    'add a sample link for the new player'
  );
  for (const [service, link] of Object.entries(SAMPLES)) {
    const embed = embedFor(link, { youtubeId });
    assert.ok(embed, `${service}: the sample link should make a player`);
    assert.equal(embed.service, service);
    assert.ok(
      (EDITOR_PLAYER_ORIGINS as readonly string[]).includes(
        new URL(embed.src).origin
      ),
      `${service}: ${new URL(embed.src).origin} is missing`
    );
  }
});

test('the live page’s players are all among the editor’s', () => {
  for (const origin of IN_PAGE_PLAYER_ORIGINS)
    assert.ok(
      (EDITOR_PLAYER_ORIGINS as readonly string[]).includes(origin),
      origin
    );
  for (const origin of EDITOR_PLAYER_ORIGINS)
    assert.match(origin, /^https:\/\/[a-z0-9.-]+$/);
});

test('the app’s policy frames the players and still no objects', () => {
  const config = readFileSync(
    new URL('../../next.config.ts', import.meta.url),
    'utf8'
  );
  assert.match(
    config,
    /`frame-src 'self' \$\{appPlayerBase\(\)\}\/ \$\{EDITOR_PLAYER_ORIGINS\.join\(' '\)\} \$\{stripe\.frame\}`/
  );
  assert.match(config, /"object-src 'none'"/);
});
