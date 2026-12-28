// The "Add a section" panel's list: every section it offers can be filled
// in there, and search finds them. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { EDITOR_BLOCKS, blockPanel, newBlockProps } =
  await import('./blocks.ts');
const {
  SECTION_CHOICES,
  SHOWN_GROUPS,
  SELLING_CHOICES,
  canAdd,
  findSections,
  notOffered,
  sectionChoices,
  sectionName,
  shownGroups,
} = await import('./section-menu.ts');
const { withoutKey } = await import('./section-keys.ts');
const { LINK_BLOCKS, READ_BLOCKS } = await import('./blocks.ts');
const { isPostingBlock } = await import('./forms.ts');

test('the panel offers every section once, named, explained and grouped', () => {
  assert.deepEqual(
    SECTION_CHOICES.filter(canAdd)
      .map((c) => c.type)
      .sort(),
    [...EDITOR_BLOCKS].sort()
  );
  const types = SECTION_CHOICES.map((c) => c.type);
  assert.equal(new Set(types).size, types.length);
  for (const choice of SECTION_CHOICES) {
    assert.ok(choice.label && choice.hint, choice.type);
    assert.notEqual(choice.label, choice.type, `${choice.type} has no name`);
    assert.equal(choice.group, ui.blockInfo(choice.type)?.group, choice.type);
    // Creators' words: pages are made of sections.
    assert.doesNotMatch(
      `${choice.label} ${choice.hint}`,
      /\b(block|site)s?\b/i,
      choice.type
    );
  }
  assert.equal(SHOWN_GROUPS[0].id, 'profile');
  assert.equal(SECTION_CHOICES[0].type, 'creator-header');
});

/** Client sections that work on a live page with no script (ui#149). */
const CLIENT_WITHOUT_SCRIPT: readonly string[] = [
  'local-time',
  // Shows the date it counts to.
  'countdown',
  // Scrolls with CSS, with a tick box to stop it.
  'text-strip',
  // Swipes with CSS scroll snapping.
  'image-carousel',
  // Shows both pictures, split where the creator set it.
  'before-after',
  // Shows its date and place; only how far away it is waits for a script.
  'event-card',
  // Opens in the page; a code is posted to the sites Worker (#513).
  'locked-link',
];

test('every section in the panel can be filled in there and needs nothing fetched', () => {
  // How each one draws on a live page, which runs no script, is
  // no-script-sections.test.ts (#254).
  for (const type of EDITOR_BLOCKS) {
    const info = ui.blockInfo(type);
    assert.ok(info, type);
    // A client section only when it draws a whole no-script form of
    // itself first (ui#149): Local time shows its place until the page
    // runs a script, then the clock.
    assert.ok(
      !info.client ||
        (CLIENT_WITHOUT_SCRIPT.includes(type) && !info.needsScript),
      `${type} needs the browser`
    );
    // Nothing the app would have to fetch or send for it. (Selling cards
    // take a buy button from the app, and without one link to `href`.)
    // A section that posts is the exception: the live page gives it where
    // to post, the sites Worker (C7, #513, src/lib/forms.ts). And one the
    // app reads on its server and keeps (READ_BLOCKS, #12) takes `data`.
    for (const prop of ['data', 'onSubmit', 'action'])
      assert.ok(
        !info.appOnly.includes(prop) ||
          (isPostingBlock(type) && prop !== 'data') ||
          // An Action card's `action` is only its press's name in counting.
          (type === 'action-card' && prop === 'action') ||
          (READ_BLOCKS.includes(type) && prop === 'data'),
        `${type} needs ${prop}`
      );
    // Every needed setting can be filled in on the panel.
    const panel = blockPanel(type);
    assert.ok(panel, type);
    for (const field of info.settings.filter((f) => f.required))
      assert.ok(
        panel.settings.some((f) => f.name === field.name),
        `${type}: ${field.name} can't be filled in`
      );
  }
});

test('every section listed can be added, and Reviews isn’t offered', () => {
  for (const choice of sectionChoices({ selling: true })) {
    assert.ok(canAdd(choice), choice.type);
    assert.equal(notOffered(choice.type), false, choice.type);
  }
  // ui keeps Reviews in a paid pack, and no free review service allows it.
  // A ui bump that adds a pack section fails here until it's decided:
  // offer it (EDITOR_BLOCKS or LINK_BLOCKS), or name it here.
  assert.deepEqual(
    (['growth', 'media', 'feeds', 'developer'] as const)
      .flatMap((pack) => ui.blocksInPack(pack).map((info) => info.id))
      .filter(notOffered),
    ['review-summary']
  );
  assert.equal(sectionName('review-summary'), 'Reviews');
  assert.ok(!findSections('reviews').some((c) => c.type === 'review-summary'));
  // The players a pasted link adds are offered, though not in the list.
  for (const type of LINK_BLOCKS) assert.equal(notOffered(type), false, type);
  assert.equal(notOffered('no-such-section'), false);
});

test('a new section from the panel starts empty', () => {
  for (const type of EDITOR_BLOCKS) {
    const props = newBlockProps(type);
    for (const value of Object.values(props)) assert.deepEqual(value, []);
  }
});

test('search finds sections by name, what they are for and group', () => {
  const types = (query: string, group?: Parameters<typeof findSections>[1]) =>
    findSections(query, group).map((c) => c.type);
  assert.equal(types('').length, SECTION_CHOICES.length);
  // Names come first.
  assert.equal(types('picture')[0], 'site-image');
  assert.ok(types('picture').includes('image-grid'));
  // Starts of words, any case, accents and apostrophes left out.
  // A name match comes before a match in what a section is for.
  assert.deepEqual(types('QUEST'), ['faq-list', 'form-section']);
  assert.deepEqual(types('whats'), ['message-card']);
  assert.ok(types('fans').includes('testimonials'));
  // Every word has to match.
  assert.deepEqual(types('picture zebra'), []);
  // Groups filter, with or without words.
  assert.deepEqual(
    findSections('', 'trust')
      .filter(canAdd)
      .map((c) => c.type),
    [
      'testimonials',
      'faq-list',
      'logo-strip',
      'media-kit',
      'stats-row',
      'timeline',
      'goal-tracker',
      'progress-list',
    ]
  );
  assert.deepEqual(types('fans', 'links'), []);
  // Packs aren't sold, so a pack's name finds nothing.
  assert.deepEqual(types('growth pack'), []);
  assert.deepEqual(types('swipe'), ['image-carousel']);
});

test('selling sections show only for a page in the selling pilot, where they can be added (#188)', () => {
  // By default, and for a page outside the pilot: none.
  for (const options of [undefined, { selling: false }]) {
    const choices = sectionChoices(options);
    assert.ok(
      choices.every(
        (c) =>
          c.type !== 'featured-pack' &&
          c.type !== 'pack-row' &&
          c.type !== 'tip-jar' &&
          c.type !== 'service-card'
      )
    );
    assert.ok(
      findSections('featured product', undefined, options).every(
        (c) => c.type !== 'featured-pack'
      )
    );
    assert.deepEqual(shownGroups(options), shownGroups());
  }
  // In the pilot: listed under Store, and added as "Not on sale yet".
  const selling = { selling: true };
  const featured = sectionChoices(selling).find(
    (c) => c.type === 'featured-pack'
  );
  assert.ok(featured);
  assert.equal(featured.label, 'Featured product');
  assert.equal(canAdd(featured), true);
  // The product row sells too (#357), under its own name.
  const row = sectionChoices(selling).find((c) => c.type === 'pack-row');
  assert.ok(row);
  assert.equal(row.label, 'Product in a list');
  assert.equal(canAdd(row), true);
  assert.equal(sectionName('pack-row'), 'Product in a list');
  // And the Tip jar (#361), which sells a tip.
  const jar = sectionChoices(selling).find((c) => c.type === 'tip-jar');
  assert.ok(jar);
  assert.equal(jar.label, 'Tip jar');
  assert.equal(jar.group, 'selling');
  assert.equal(canAdd(jar), true);
  assert.equal(sectionName('tip-jar'), 'Tip jar');
  // And a Service (#348), which sells custom work.
  const service = sectionChoices(selling).find(
    (c) => c.type === 'service-card'
  );
  assert.ok(service);
  assert.equal(service.label, 'Service');
  assert.equal(service.group, 'selling');
  assert.equal(canAdd(service), true);
  assert.equal(sectionName('service-card'), 'Service');
  assert.equal(sectionName('featured-pack'), 'Featured product');
  assert.ok(SELLING_CHOICES.every((c) => canAdd(c)));
  assert.ok(shownGroups(selling).some((g) => g.id === 'selling'));
  assert.ok(
    findSections('featured product', 'selling', selling).some(
      (c) => c.type === 'featured-pack'
    )
  );
  // Every other section is still listed once.
  assert.equal(
    sectionChoices(selling).length,
    sectionChoices().length + SELLING_CHOICES.length
  );
});

test('a Membership is offered only where this deploy sells them (#346)', () => {
  const offered = (env: Record<string, string>) =>
    sectionChoices({ selling: true, without: withoutKey(env) }).some(
      (choice) => choice.type === 'pricing-table'
    );
  assert.ok(!offered({ SELLING: 'on' }));
  assert.ok(!offered({ MEMBERSHIPS: 'on' }));
  assert.ok(offered({ SELLING: 'on', MEMBERSHIPS: 'on' }));
});
