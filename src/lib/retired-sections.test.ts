// A section Add a section stops offering keeps drawing on the pages that
// already have it (#1178). Every type that was ever saved must still have a
// settings panel: offered, selling or in RETIRED_BLOCKS. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const {
  OFFERED_BLOCKS,
  RETIRED_BLOCKS,
  SELLING_BLOCKS,
  blockPanel,
  isEditorBlock,
  isSavedBlock,
  readyProps,
} = await import('./blocks.ts');

/**
 * Every section type creators could save as of 18 Dec 2026. Add a type here
 * when it's first offered; never take one out, because a published page may
 * still hold it. A type that leaves Add a section goes into RETIRED_BLOCKS.
 */
const EVER_SAVED = [
  'creator-header',
  'social-icons',
  'social-card',
  'save-contact',
  'link-list',
  'link-card',
  'featured-link',
  'logo-tile',
  'link-chip',
  'app-badges',
  'booking-card',
  'membership-card',
  'collection',
  'site-image',
  'image-grid',
  'text-block',
  'section-heading',
  'quote-block',
  'spacer',
  'testimonials',
  'faq-list',
  'message-card',
  'form-section',
  'contact-form',
  'newsletter-band',
  'map-card',
  'qr-code',
  'local-time',
  'countdown',
  'logo-strip',
  'text-strip',
  'media-kit',
  'stats-row',
  'timeline',
  'goal-tracker',
  'progress-list',
  'reel-grid',
  'image-carousel',
  'before-after',
  'now-playing',
  'tech-stack',
  'discount-code',
  'tile-gallery',
  'video-tile',
  'audio-player',
  'github-profile',
  'top-picks',
  'event-list',
  'locked-link',
  'latest-videos',
  'latest-posts',
  'podcast-episodes',
  'repo-card',
  'repo-list',
  'package-stats',
  'contribution-graph',
  'live-status',
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'amazon-music-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
  'calendar-embed',
  'ticket-embed',
  'booking-embed',
  // First offered 24 Dec 2026 (#1187).
  'action-card',
  'event-card',
  'featured-pack',
  'pack-row',
  'lead-magnet',
  'tip-jar',
  'service-card',
  'pricing-table',
];

const UNKNOWN = 'A section Levuche knows';

test('every type ever saved still has a panel, so live pages keep it', () => {
  for (const type of EVER_SAVED) {
    const panel = blockPanel(type);
    assert.ok(
      panel,
      `${type} lost its panel: pages that have it would drop it. Move it to RETIRED_BLOCKS instead of deleting it.`
    );
    assert.ok(panel.label, `${type} has no name in the editor`);
    assert.ok(
      !readyProps(type, {}).missing.includes(UNKNOWN),
      `${type} would be left off live pages as unknown`
    );
  }
});

test('the list of saved types grows with what the editor offers', () => {
  for (const type of [...OFFERED_BLOCKS, ...SELLING_BLOCKS])
    assert.ok(
      EVER_SAVED.includes(type),
      `add ${type} to EVER_SAVED in this test`
    );
});

test('a retired section still draws but cannot be added', () => {
  for (const [type, label] of Object.entries(RETIRED_BLOCKS)) {
    assert.ok(ui.blockInfo(type), `ui no longer draws ${type}`);
    assert.equal(isEditorBlock(type), false, `${type} is still offered`);
    assert.equal(isSavedBlock(type), true);
    assert.equal(blockPanel(type)?.label, label);
  }
});

test('a type Levuche never had is still left off', () => {
  assert.equal(isSavedBlock('not-a-section'), false);
  assert.equal(blockPanel('not-a-section'), undefined);
  assert.deepEqual(readyProps('not-a-section', {}).missing, [UNKNOWN]);
});
