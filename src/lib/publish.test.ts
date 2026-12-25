// The checks a draft passes before it's published (#21): sections, pictures
// that have gone, and colours too faint to read. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const {
  agentSeenMark,
  DESIGN_FIX,
  designProblems,
  draftFiles,
  draftPriceReminder,
  draftPrivacyReminder,
  MISSING_BACKGROUND,
  MISSING_PICTURE,
  ownFiles,
  publishProblems,
  sectionHighlightProblem,
} = await import('./publish.ts');
const { lookDesign } = await import('./design.ts');
const { detailsKind, sellsProduct } = await import('./blocks.ts');
const { appUrl } = await import('./site.ts');
const { SITE_LOOK_NAMES } = await import('@levuche/ui');

const mine = '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
const gone = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const draft = (
  theme: Record<string, unknown>,
  src = `${appUrl}/files/${mine}`
): SiteSnapshot => ({
  theme,
  pages: [
    {
      id: 'page-1',
      path: '',
      title: 'Home',
      frame: 'column',
      hidden: false,
      layouts: {},
      blocks: [{ id: 'block-1', type: 'site-image', props: { src } }],
    },
  ],
});

test("only this app's own pictures are looked up", () => {
  assert.deepEqual(
    ownFiles({
      src: `${appUrl}/files/${mine}`,
      items: [{ image: `${appUrl}/files/${mine}` }, { image: 'x' }],
      other: `https://example.com/files/${gone}`,
    }),
    [mine]
  );
  assert.deepEqual(ownFiles(undefined), []);
  assert.deepEqual(draftFiles(draft({})), [mine]);
});

test('a picture that has gone needs a fix, once looked up', () => {
  const problems = (kept?: Set<string>) =>
    publishProblems(draft({}), kept).find((fix) => fix.blockId === 'block-1')
      ?.problems ?? [];
  assert.ok(problems(new Set()).includes(MISSING_PICTURE));
  assert.ok(!problems(new Set([mine])).includes(MISSING_PICTURE));
  // Not looked up: not checked.
  assert.ok(!problems().includes(MISSING_PICTURE));
});

test('on a site with several pages, a fix says which page it is on (#22)', () => {
  const two = draft({});
  two.pages.push({
    ...two.pages[0],
    id: 'page-2',
    path: 'shop',
    title: 'Shop',
  });
  two.pages[1].blocks = [];
  assert.deepEqual(
    publishProblems(two, new Set()).map((fix) => [fix.blockId, fix.page]),
    [
      ['block-1', { id: 'page-1', title: 'Home' }],
      [null, { id: 'page-2', title: 'Shop' }],
    ]
  );
  assert.equal('page' in publishProblems(draft({}), new Set())[0], false);
});

test('a background picture that has gone needs a fix in the design', () => {
  const picture = `${appUrl}/files/${gone}`;
  const withPicture = draft(
    { background: { type: 'image', src: picture } },
    'https://x.test/a.png'
  );
  assert.deepEqual(draftFiles(withPicture), [gone]);
  const design = (kept?: Set<string>) =>
    publishProblems(withPicture, kept).find((fix) => fix.label === DESIGN_FIX)
      ?.problems ?? [];
  assert.deepEqual(design(new Set()), [MISSING_BACKGROUND]);
  assert.deepEqual(design(new Set([gone])), []);
  assert.deepEqual(design(), []);
});

test('every ready-made look can be read', () => {
  assert.deepEqual(designProblems({}), []);
  for (const name of SITE_LOOK_NAMES)
    assert.deepEqual(designProblems(lookDesign(name)), [], name);
});

test('colours too faint to read hold the publish back, in plain words', () => {
  const faint = { colors: { bg: '#ffffff', text: '#eeeeee', link: '#eeeeee' } };
  const said = designProblems(faint);
  assert.ok(said.includes('Text on the page is too faint to read.'));
  assert.ok(said.includes('Links on the page are too faint to read.'));
  const fix = publishProblems(draft(faint), new Set([mine])).find(
    (one) => one.label === DESIGN_FIX
  );
  assert.equal(fix?.blockId, null);
  assert.deepEqual(fix?.problems, said);
});

// B4: a section counts as selling only when it's linked to a real product,
// for every section ui has, by the same check (sellsProduct).
const PRODUCT = {
  itemId: 'item_1',
  variantId: 'variant_1',
  priceId: 'price_1',
};

const pageOf = (
  blocks: { type: string; props: Record<string, unknown> }[],
  legal?: SiteSnapshot['legal']
): SiteSnapshot => ({
  theme: {},
  legal,
  pages: [
    {
      id: 'page-1',
      path: '',
      title: 'Home',
      frame: 'column',
      hidden: false,
      layouts: {},
      blocks: blocks.map((block, i) => ({ id: `block-${i + 1}`, ...block })),
    },
  ],
});

const membership = {
  title: 'All guides',
  price: '$49',
  was: '$181',
  perks: ['13 guides'],
  href: 'https://shop.example/bundle',
};
const booking = {
  title: 'Book a free call',
  duration: '15 min',
  price: 'Free',
  href: 'https://cal.example/call',
};

test('a booking or membership card with no product makes no shop of the page', () => {
  assert.equal(sellsProduct('membership-card', membership), false);
  assert.equal(sellsProduct('booking-card', booking), false);
  assert.equal(
    detailsKind({ type: 'membership-card', props: membership }),
    null
  );
  assert.equal(
    draftPrivacyReminder(
      pageOf([
        { type: 'membership-card', props: membership },
        { type: 'booking-card', props: { ...booking, sell: null } },
      ])
    ),
    null
  );
});

test('a section linked to a real product still asks for a Privacy policy', () => {
  const linked = { ...membership, sell: PRODUCT };
  assert.equal(sellsProduct('membership-card', linked), true);
  assert.equal(
    draftPrivacyReminder(
      pageOf([{ type: 'booking-card', props: { ...booking, sell: PRODUCT } }])
    ),
    'sells'
  );
  // A product inside a list item counts too: each plan of a pricing table.
  const plans = {
    plans: [
      { name: 'Basic', price: '$5', features: [] },
      { name: 'Pro', price: '$9', features: [], sell: PRODUCT },
    ],
  };
  assert.equal(sellsProduct('pricing-table', plans), true);
  assert.equal(
    sellsProduct('pricing-table', {
      plans: [{ name: 'Basic', price: '$5', features: [] }],
    }),
    false
  );
  // A ref that names nothing a creator's page can sell isn't a product.
  assert.equal(
    sellsProduct('membership-card', { ...membership, sell: { itemId: '' } }),
    false
  );
  assert.equal(
    sellsProduct('membership-card', {
      ...membership,
      sell: { planVersionId: 'plan_1' },
    }),
    false
  );
  // With a Privacy policy linked, there's nothing to remind.
  assert.equal(
    draftPrivacyReminder(
      pageOf([{ type: 'membership-card', props: linked }], {
        privacy: 'https://sam.example/privacy',
      })
    ),
    null
  );
});

test('a page that shows prices is reminded of a Refund policy and a Legal notice (#664)', () => {
  const priced = [{ type: 'membership-card', props: membership }];
  const stamp = { number: 1 };
  assert.equal(draftPriceReminder(pageOf(priced)), 'both');
  // Linked, or written with a published version; a draft doesn't count.
  assert.equal(
    draftPriceReminder(
      pageOf(priced, { refund: 'https://sam.example/refunds' })
    ),
    'notice'
  );
  assert.equal(
    draftPriceReminder(pageOf(priced), [{ kind: 'notice', newest: stamp }]),
    'refund'
  );
  assert.equal(
    draftPriceReminder(pageOf(priced), [
      { kind: 'refund', newest: null },
      { kind: 'notice', newest: stamp },
    ]),
    'refund'
  );
  assert.equal(
    draftPriceReminder(
      pageOf(priced, { refund: 'https://sam.example/refunds' }),
      [{ kind: 'notice', newest: stamp }]
    ),
    null
  );
  // Nothing to say with no price, a free one, or a product Levuche sells,
  // whose policies the selling checks ask for.
  for (const block of [
    { type: 'link-list', props: { links: [] } },
    { type: 'booking-card', props: booking },
    { type: 'membership-card', props: { ...membership, sell: PRODUCT } },
  ])
    assert.equal(draftPriceReminder(pageOf([block])), null, block.type);
});

test('an existing page gets the same reminder as before', () => {
  // A newsletter sign-up collects details, as it always did.
  const page = pageOf([
    { type: 'link-list', props: { links: [] } },
    { type: 'newsletter-band', props: { title: 'News' } },
  ]);
  assert.equal(draftPrivacyReminder(page), 'collects');
  // A page of links has nothing to remind.
  assert.equal(
    draftPrivacyReminder(pageOf([{ type: 'link-list', props: { links: [] } }])),
    null
  );
  // A product on sale with a sign-up beside it: selling wins, as before.
  page.pages[0].blocks.push({
    id: 'block-3',
    type: 'membership-card',
    props: { ...membership, sell: PRODUCT },
  });
  assert.equal(draftPrivacyReminder(page), 'sells');
});

test("what the Publish screen showed of agents' work: the newest change, and a discard of theirs (#1083)", () => {
  const at = '2026-01-02T03:04:05.000Z';
  const later = '2026-01-02T03:05:00.000Z';
  assert.equal(agentSeenMark(undefined, null), '');
  assert.equal(agentSeenMark(at, null), at);
  // A person's discard is not an agent's work.
  assert.equal(agentSeenMark(at, { agent: null, at: later }), at);
  // An agent's discard counts, with or without a change of its own.
  const both = agentSeenMark(at, { agent: 'client-1', at: later });
  const alone = agentSeenMark(undefined, { agent: 'client-1', at: later });
  assert.notEqual(both, at);
  assert.notEqual(alone, '');
  assert.notEqual(both, alone);
  // The editor's own sheet sends no mark: an agent's discard stops it.
  assert.notEqual(alone, agentSeenMark(undefined, null));
});

test('a section’s highlight colour is held to the page’s own rule (#731)', () => {
  const design = { colors: { bg: '#F6F0E6', surface: '#FFFFFF' } };
  assert.equal(
    sectionHighlightProblem(design, { highlightColor: '#DC6530' }),
    null
  );
  assert.match(
    sectionHighlightProblem(design, { highlightColor: '#F2C9A8' }) ?? '',
    /reads? at .* to 1 on this section\. Pick a colour that reads at 3 to 1/
  );
  assert.equal(sectionHighlightProblem(design, undefined), null);
});
