// The "Add a section" panel's list: every section it offers works on a live
// page, which runs no script, and search finds them. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { EDITOR_BLOCKS, blockPanel, readyProps, newBlockProps } =
  await import('./blocks.ts');
const {
  SECTION_CHOICES,
  SHOWN_GROUPS,
  PACK_NAMES,
  PAID_PACKS,
  SELLING_CHOICES,
  canAdd,
  findSections,
  packSections,
  sectionChoices,
  shownGroups,
} = await import('./section-menu.ts');
const { isEditorBlock } = await import('./blocks.ts');

type Field = import('@levuche/ui').SettingField;

/** A filled-in value for a setting, as a creator might type it. */
function sample(field: Field): unknown {
  switch (field.type) {
    case 'text':
      return field.name === 'to' ? '+15551234567' : `Sample ${field.name}`;
    case 'longText':
      return 'Some words.';
    case 'link':
      return 'https://example.com/page';
    case 'picture':
      return 'https://example.com/picture.png';
    case 'toggle':
      return false;
    case 'number':
      return field.min ?? 1;
    case 'choice':
      return field.multiple ? [field.options[0]] : field.options[0];
    case 'colour':
      return '#336699';
    case 'dateTime':
      return '2027-01-01T10:00';
    case 'list':
      return Array.from({ length: Math.max(field.min ?? 0, 2) }, () =>
        field.fields
          ? filled(field.fields)
          : sample({ name: 'item', label: 'Item', type: field.of ?? 'text' })
      );
    case 'group':
      return filled(field.fields);
    default:
      return undefined;
  }
}

function filled(fields: readonly Field[]) {
  return Object.fromEntries(
    fields.map((field) => [field.name, sample(field)] as const)
  );
}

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

test('every section in the panel works on a live page, which runs no script', () => {
  for (const type of EDITOR_BLOCKS) {
    const info = ui.blockInfo(type);
    assert.ok(info, type);
    assert.equal(info.client, false, `${type} needs the browser`);
    // Nothing the app would have to fetch or send for it. (Selling cards
    // take a buy button from the app, and without one link to `href`.)
    for (const prop of ['data', 'onSubmit', 'action'])
      assert.ok(!info.appOnly.includes(prop), `${type} needs ${prop}`);
    // Every needed setting can be filled in on the panel.
    const panel = blockPanel(type);
    assert.ok(panel, type);
    for (const field of info.settings.filter((f) => f.required))
      assert.ok(
        panel.settings.some((f) => f.name === field.name),
        `${type}: ${field.name} can't be filled in`
      );

    // Filled in, it draws as plain HTML: no button that waits for a script,
    // no form and no frame from another site.
    const ready = readyProps(type, filled(panel.settings));
    assert.deepEqual(ready.missing, [], type);
    const Component = (ui as unknown as Record<string, unknown>)[
      info.component
    ] as Parameters<typeof createElement>[0];
    const html = renderToStaticMarkup(createElement(Component, ready.props))
      // Profile's turning words keep a pause button, which does nothing on
      // a live page yet; there the visitor's reduced motion stops them.
      .replace(/<button[^>]*data-action="motion_pause"/g, '');
    assert.match(html, new RegExp(`data-block="${type}"`), type);
    assert.doesNotMatch(html, /<(button|form|iframe|script)\b/, type);
  }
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
    // The note names every section in the pack, the ones links add too.
    assert.equal(packSections(pack).length, inPack.length, pack);
    assert.ok(!packSections(pack).some((name) => inPack.includes(name)), pack);
  }
  // Core sections have no lock, and a locked one is never added.
  for (const choice of SECTION_CHOICES)
    assert.equal(
      Boolean(choice.pack),
      ui.blockInfo(choice.type)?.pack !== 'core',
      choice.type
    );
  assert.ok(!SECTION_CHOICES.some((c) => c.pack && canAdd(c)));
  // Locked sections sit after the free ones in their group.
  const media = findSections('', 'media');
  assert.deepEqual(
    media.slice(0, 2).map((c) => c.type),
    ['site-image', 'image-grid']
  );
  assert.ok(media.slice(2).every((c) => c.pack === 'media'));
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
  assert.deepEqual(types('QUEST'), ['faq-list']);
  assert.deepEqual(types('whats'), ['message-card']);
  assert.ok(types('fans').includes('testimonials'));
  // Every word has to match.
  assert.deepEqual(types('picture zebra'), []);
  // Groups filter, with or without words.
  assert.deepEqual(
    findSections('', 'trust')
      .filter(canAdd)
      .map((c) => c.type),
    ['testimonials', 'faq-list']
  );
  assert.deepEqual(types('fans', 'links'), []);
  // A pack's name finds its sections.
  assert.ok(types('developer pack').includes('tech-stack'));
  assert.deepEqual(types('swipe'), ['image-carousel']);
});

test('selling sections show only for a page in the selling pilot, and are not added yet', () => {
  // By default, and for a page outside the pilot: none.
  for (const options of [undefined, { selling: false }]) {
    const choices = sectionChoices(options);
    assert.ok(choices.every((c) => c.type !== 'featured-pack' && !c.soon));
    assert.ok(
      findSections('featured product', undefined, options).every(
        (c) => c.type !== 'featured-pack'
      )
    );
    assert.deepEqual(shownGroups(options), shownGroups());
  }
  assert.deepEqual(sectionChoices(), SECTION_CHOICES);

  // In the pilot: listed under Selling, said to come next, never added.
  const selling = { selling: true };
  const featured = sectionChoices(selling).find(
    (c) => c.type === 'featured-pack'
  );
  assert.ok(featured);
  assert.equal(featured.label, 'Featured product');
  assert.equal(featured.soon, true);
  assert.equal(canAdd(featured), false);
  assert.ok(SELLING_CHOICES.every((c) => c.soon && !canAdd(c)));
  assert.ok(shownGroups(selling).some((g) => g.id === 'selling'));
  assert.ok(
    findSections('featured product', 'selling', selling).some(
      (c) => c.type === 'featured-pack'
    )
  );
  // Every other section is still listed once.
  assert.equal(
    sectionChoices(selling).length,
    SECTION_CHOICES.length + SELLING_CHOICES.length
  );
});
