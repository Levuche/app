// What @levuche/ui 0.13.0 asks of the app ("An app must change" in its
// CHANGELOG): a required field that doesn't show isn't asked for, a social
// card needs somewhere to go, a store badge links to its own store, an FAQ
// saved with "Open at first" keeps that question open, and a calendar's
// secret address is refused. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { blockProblems, readyProps } = await import('./blocks.ts');

const PICTURE = 'https://pictures.levuche.page/a/b.jpg';

test('a picture marked only decoration publishes with no description', () => {
  const decoration = { src: PICTURE, decorative: true };
  assert.deepEqual(readyProps('site-image', decoration).missing, []);
  assert.ok(
    !blockProblems('site-image', decoration).some((line) =>
      line.startsWith('Fill in')
    )
  );
  // Without the toggle, the description is still needed.
  assert.ok(readyProps('site-image', { src: PICTURE }).missing.length > 0);
});

test('a social card is asked for its profile address only when it needs one', () => {
  const pasted = blockProblems('social-card', {
    platform: 'x',
    handle: 'https://x.com/levuche',
  });
  assert.ok(
    !pasted.some((line) => line.includes('username')),
    pasted.join('\n')
  );
  const mastodon = blockProblems('social-card', {
    platform: 'mastodon',
    handle: 'asha@mastodon.social',
  });
  assert.ok(
    !mastodon.some((line) => line.startsWith('Add')),
    mastodon.join('\n')
  );
  const discord = blockProblems('social-card', {
    platform: 'discord',
    handle: 'asha',
  });
  assert.ok(discord.some((line) => line.startsWith('Add the address')));
});

test('a store badge whose link is on another site is named before publishing', () => {
  const problems = blockProblems('app-badges', {
    apps: [
      { store: 'app-store', href: 'https://example.com/my-app' },
      {
        store: 'google-play',
        href: 'https://play.google.com/store/apps/details?id=a.b',
      },
    ],
  });
  assert.deepEqual(problems, [
    '“https://example.com/my-app” won’t show: the link on the App Store badge has to be the app’s page on apps.apple.com.',
  ]);
});

test('an FAQ saved with Open at first opens that question', () => {
  const items = [
    { question: 'One?', answer: 'Yes' },
    { question: 'Two?', answer: 'Yes' },
  ];
  const open = (props: Record<string, unknown>) =>
    (readyProps('faq-list', props).props.items as { open?: boolean }[]).map(
      (item) => item.open === true
    );
  assert.deepEqual(open({ items, defaultOpen: 1 }), [false, true]);
  // One past the last opens the last, as ui does.
  assert.deepEqual(open({ items, defaultOpen: 5 }), [false, true]);
  // A question marked open itself wins.
  assert.deepEqual(
    open({ items: [items[0], { ...items[1], open: true }], defaultOpen: 0 }),
    [false, true]
  );
  assert.deepEqual(open({ items }), [false, false]);
});

test('a calendar’s secret address is refused', () => {
  const problems = blockProblems('calendar-embed', {
    src: 'https://calendar.google.com/calendar/ical/asha%40gmail.com/private-0123456789abcdef/basic.ics',
  });
  assert.ok(
    problems.includes(
      'This is your calendar’s secret address. Use its public address instead.'
    ),
    problems.join('\n')
  );
});
