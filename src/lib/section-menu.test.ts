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
  PACK_NAMES,
  PAID_PACKS,
  SELLING_CHOICES,
  canAdd,
  findSections,
  KEPT_FREE,
  packSections,
  packSectionTypes,
  sectionChoices,
  sectionName,
  shownGroups,
} = await import('./section-menu.ts');
const { isEditorBlock, READ_BLOCKS } = await import('./blocks.ts');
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

test('a pack counts the same sections in the panel, its note and Settings (#696)', () => {
  for (const pack of PAID_PACKS) {
    const sold = packSectionTypes(pack);
    // Every section in the pack, but the players kept free.
    assert.deepEqual(
      sold,
      ui
        .blocksInPack(pack)
        .map((info) => info.id)
        .filter((type) => !KEPT_FREE.has(type)),
      pack
    );
    assert.ok(!sold.some((type) => KEPT_FREE.has(type)), pack);
    // The panel locks exactly these, and the note and Settings name them.
    assert.deepEqual(
      SECTION_CHOICES.filter((c) => c.pack === pack)
        .map((c) => c.type)
        .sort(),
      [...sold].sort(),
      pack
    );
    assert.equal(packSections(pack).length, sold.length, pack);
  }
  // The Media pack's players come from a pasted link, free: not counted.
  const media = packSections('media');
  for (const name of [
    'Spotify',
    'SoundCloud',
    'Apple Music',
    'Deezer',
    'Amazon Music',
  ])
    assert.ok(!media.some((one) => one.includes(name)), name);
  assert.ok(
    ui.blocksInPack('media').some((info) => KEPT_FREE.has(info.id)),
    'the Media pack holds players kept free'
  );
});

test('every section in a paid pack is listed locked, unless a link adds it', () => {
  assert.deepEqual(PAID_PACKS, ['growth', 'media', 'feeds', 'developer']);
  for (const pack of PAID_PACKS) {
    assert.ok(PACK_NAMES[pack], pack);
    const inPack = ui.blocksInPack(pack).map((info) => info.id);
    assert.deepEqual(
      SECTION_CHOICES.filter((c) => c.pack === pack)
        .map((c) => c.type)
        .sort(),
      inPack.filter((type) => !isEditorBlock(type)).sort(),
      pack
    );
    // The note and Settings name the sections the panel locks, one each.
    assert.equal(packSections(pack).length, packSectionTypes(pack).length);
    assert.ok(!packSections(pack).some((name) => inPack.includes(name)), pack);
  }
  // Core sections and the pack sections kept free have no lock, and a
  // locked one is never added.
  for (const choice of SECTION_CHOICES)
    assert.equal(
      Boolean(choice.pack),
      ui.blockInfo(choice.type)?.pack !== 'core' && !KEPT_FREE.has(choice.type),
      choice.type
    );
  assert.ok(!SECTION_CHOICES.some((c) => c.pack && canAdd(c)));
  // Locked sections sit after the free ones in their group.
  const feeds = findSections('', 'feeds', { packs: PAID_PACKS });
  const firstLocked = feeds.findIndex((c) => c.pack);
  assert.ok(firstLocked > 1);
  assert.ok(feeds.slice(firstLocked).every((c) => c.pack));
  assert.ok(feeds.slice(0, firstLocked).every(canAdd));
});

test('a new section from the panel starts empty', () => {
  for (const type of EDITOR_BLOCKS) {
    const props = newBlockProps(type);
    for (const value of Object.values(props)) assert.deepEqual(value, []);
  }
});

test('search finds sections by name, what they are for and group', () => {
  const types = (query: string, group?: Parameters<typeof findSections>[1]) =>
    findSections(query, group, { packs: PAID_PACKS }).map((c) => c.type);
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
  // A pack's name finds its sections.
  assert.ok(types('growth pack').includes('review-summary'));
  // Free ones are found by their own names, not the pack's.
  assert.ok(!types('developer pack').includes('github-profile'));
  assert.ok(!types('developer pack').includes('repo-card'));
  assert.ok(!types('developer pack').includes('contribution-graph'));
  assert.ok(!types('growth pack').includes('locked-link'));
  assert.deepEqual(types('swipe'), ['image-carousel']);
});

test('a locked section is listed only while its pack is on show (#660)', () => {
  // No pack to have: nothing locked, by list, group or search.
  assert.ok(sectionChoices().every(canAdd));
  assert.deepEqual(
    sectionChoices(),
    SECTION_CHOICES.filter((c) => !c.pack)
  );
  assert.ok(findSections('developer pack').every(canAdd));
  assert.ok(!findSections('reviews').some((c) => c.type === 'review-summary'));
  // One pack the page can buy: its sections alone, after the free ones.
  const locked = sectionChoices({ packs: ['growth'] }).filter((c) => c.pack);
  assert.ok(locked.length);
  assert.ok(locked.every((c) => c.pack === 'growth'));
  assert.deepEqual(sectionChoices({ packs: PAID_PACKS }), SECTION_CHOICES);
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
          c.type !== 'service-card' &&
          !c.soon
      )
    );
    assert.ok(
      findSections('featured product', undefined, options).every(
        (c) => c.type !== 'featured-pack'
      )
    );
    assert.deepEqual(shownGroups(options), shownGroups());
  }
  // In the pilot: listed under Selling, and added as "Not on sale yet".
  const selling = { selling: true };
  const featured = sectionChoices(selling).find(
    (c) => c.type === 'featured-pack'
  );
  assert.ok(featured);
  assert.equal(featured.label, 'Featured product');
  assert.equal(featured.soon, undefined);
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
  assert.ok(SELLING_CHOICES.every((c) => !c.soon && canAdd(c)));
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
