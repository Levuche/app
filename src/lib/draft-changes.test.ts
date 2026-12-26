// What a draft changes from the live version (app#1061).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SiteSnapshot } from './db.ts';
import {
  changedParts,
  changesInWords,
  draftChanges,
  liveAsDraft,
  withoutChanges,
} from './draft-changes.ts';

const live = (): SiteSnapshot => ({
  theme: { look: 'paper' },
  legal: { footer: { note: 'Made by Sam' }, custom: [] },
  settings: { tagLinks: false },
  pages: [
    {
      id: 'home',
      path: '',
      title: 'Home',
      frame: 'beside',
      hidden: false,
      shareTitle: null,
      shareDescription: null,
      blocks: [
        { id: 'a', type: 'creator-header', props: { name: 'Sam' } },
        { id: 'b', type: 'link-list', props: { links: [] } },
        { id: 'c', type: 'text', props: { text: 'Hello' } },
      ],
      layouts: {},
    },
  ],
});

const kinds = (draft: SiteSnapshot, from = live()) =>
  draftChanges(draft, from).map((change) => `${change.kind} ${change.key}`);

test('a draft that is the live version has no changes', () => {
  assert.deepEqual(draftChanges(live(), live()), []);
  assert.equal(changesInWords([]), '');
  // The same settings written in another order are the same.
  const draft = live();
  draft.pages[0].blocks[1].props = { links: [] };
  draft.theme = { look: 'paper' };
  assert.deepEqual(draftChanges(draft, live()), []);
});

test('sections added, changed and removed are told apart, by id', () => {
  const draft = live();
  const [a, b] = draft.pages[0].blocks;
  draft.pages[0].blocks = [
    { ...a, props: { name: 'Sam Lee' } },
    b,
    { id: 'd', type: 'text', props: { text: 'New' } },
  ];
  assert.deepEqual(kinds(draft), [
    'section-changed block:a',
    'section-added block:d',
    'section-removed block:c',
  ]);
  assert.equal(changesInWords(draftChanges(draft, live())), '3 sections');
});

test('only moving the sections both have counts as a new order', () => {
  const added = live();
  added.pages[0].blocks.unshift({ id: 'd', type: 'text', props: {} });
  assert.deepEqual(kinds(added), ['section-added block:d']);

  const moved = live();
  moved.pages[0].blocks.reverse();
  assert.deepEqual(kinds(moved), ['order order:home']);
  assert.equal(
    changesInWords(draftChanges(moved, live())),
    'the order of sections'
  );
});

test('each other part of the draft is its own change', () => {
  const draft = live();
  const [home] = draft.pages;
  home.layouts = { phone: [{ i: 'a', x: 0, y: 0, w: 2, h: 2 }] };
  home.frame = 'column';
  home.title = 'Start';
  home.shareTitle = 'Sam’s page';
  draft.theme = { look: 'night' };
  draft.legal = { footer: { note: 'Other' }, terms: 'p1' } as never;
  draft.settings = { tagLinks: true, barColor: '#000000' };
  assert.deepEqual(kinds(draft), [
    'arrangement layout:home:phone',
    'frame frame:home',
    'page page:home',
    'sharing sharing:home',
    'design design',
    'footer footer',
    'policy-links policy-links',
    'sharing-look sharing-look',
    'tag-links tag-links',
  ]);
  assert.equal(
    changesInWords(draftChanges(draft, live())),
    'how sections are arranged, the page layout, the page’s name, the design, the footer, the policy links, the search and sharing settings and link tagging'
  );
  assert.deepEqual(
    changedParts(draftChanges(draft, live())).map((part) => part.what),
    [
      'layout:home:phone',
      'frame:home',
      'page:home',
      'sharing',
      'design',
      'footer',
      'policy-links',
      'tag-links',
    ]
  );
});

test('the contact details buyers see are never a change', () => {
  const draft = live();
  draft.legal = { ...draft.legal, contact: { email: 'new' } } as never;
  const from = live();
  from.legal = { ...from.legal, contact: { email: 'old' } } as never;
  assert.deepEqual(draftChanges(draft, from), []);
  // And the live version, written back, keeps the draft's.
  assert.deepEqual(
    (liveAsDraft(from, draft).legal as Record<string, unknown>).contact,
    { email: 'new' }
  );
  const none = live();
  assert.equal(
    'contact' in (liveAsDraft(from, none).legal as Record<string, unknown>),
    false
  );
});

test('the parts a write saves again name each section and its page’s order', () => {
  const draft = live();
  draft.pages[0].blocks.pop();
  draft.pages[0].blocks[0].props = { name: 'Sam Lee' };
  assert.deepEqual(
    changedParts(draftChanges(draft, live())).map((part) => part.what),
    ['block:a', 'block:c', 'order:home']
  );
});

test('a cover copied at publish is not the creator’s change', () => {
  const from = live();
  from.pages[0].blocks.push(
    {
      id: 'v',
      type: 'youtube-video',
      props: { url: 'https://youtu.be/x', poster: 'https://app/files/f1' },
    },
    {
      id: 'w',
      type: 'youtube-video',
      props: { url: 'https://youtu.be/y', poster: 'https://app/files/mine' },
    }
  );
  const draft = live();
  draft.pages[0].blocks.push(
    { id: 'v', type: 'youtube-video', props: { url: 'https://youtu.be/x' } },
    {
      id: 'w',
      type: 'youtube-video',
      props: { url: 'https://youtu.be/y', poster: 'https://app/files/mine' },
    }
  );
  // Without knowing the copied covers, the poster reads as a change.
  assert.deepEqual(kinds(draft, liveAsDraft(from, draft)), [
    'section-changed block:v',
  ]);
  // With them, only the creator's own poster stays.
  const back = liveAsDraft(from, draft, new Set(['f1']));
  assert.deepEqual(draftChanges(draft, back), []);
  assert.deepEqual(back.pages[0].blocks.at(-1)?.props, {
    url: 'https://youtu.be/y',
    poster: 'https://app/files/mine',
  });
});

test('what an old version doesn’t hold stays the draft’s', () => {
  const old = {
    theme: { look: 'paper' },
    pages: [
      {
        id: 'home',
        path: '',
        blocks: [{ id: 'a', type: 'creator-header', props: { name: 'Sam' } }],
      },
    ],
  } as unknown as SiteSnapshot;
  const draft = live();
  draft.pages[0].shareTitle = 'Mine';
  draft.settings = { tagLinks: true, siteIcon: 'icon' };
  const back = liveAsDraft(old, draft);
  assert.deepEqual(back.legal, draft.legal);
  assert.deepEqual(back.settings, draft.settings);
  assert.equal(back.pages[0].shareTitle, 'Mine');
  assert.equal(back.pages[0].title, 'Home');
  assert.equal(back.pages[0].frame, 'beside');
  assert.deepEqual(back.pages[0].layouts, {});
  // Only the sections differ.
  assert.deepEqual(kinds(draft, back), [
    'section-added block:b',
    'section-added block:c',
  ]);
});

// Several pages on one site (#22).

const page = (id: string, path = id): SiteSnapshot['pages'][number] => ({
  ...live().pages[0],
  id,
  path,
  title: id,
  blocks: [{ id: `${id}-1`, type: 'text', props: {} }],
});
const withPages = (...pages: ReturnType<typeof page>[]) => {
  const site = live();
  site.pages.push(...pages);
  return site;
};
const paths = (site: SiteSnapshot) =>
  site.pages.map((one) => `${one.id}:${one.path}`).join(' ');

test('a page added, removed, moved or renamed is one change each', () => {
  const was = withPages(page('shop'), page('about'));
  const added = withPages(page('shop'), page('about'), page('guide'));
  assert.deepEqual(kinds(added, was), ['page-added page:guide']);
  const removed = withPages(page('about'));
  assert.deepEqual(kinds(removed, was), ['page-removed page:shop']);
  const moved = withPages(page('about'), page('shop'));
  assert.deepEqual(kinds(moved, was), ['page-order pages']);
  const renamed = withPages(
    { ...page('shop', 'store'), title: 'Store' },
    page('about')
  );
  assert.deepEqual(kinds(renamed, was), ['page page:shop']);
  assert.equal(
    changesInWords(draftChanges(renamed, was)),
    'the settings of Store'
  );
  assert.equal(changesInWords(draftChanges(added, live())), '3 pages');
  assert.deepEqual(
    changedParts(draftChanges(moved, was)).map((part) => part.what),
    ['pages']
  );
});

test('a page the draft no longer has is in the live version to go back to', () => {
  const was = withPages(page('about'));
  assert.equal(paths(liveAsDraft(was, live())), 'home: about:about');
  assert.equal(paths(liveAsDraft(live(), was)), 'home:');
});

test('discarding a page’s change puts back that page alone', () => {
  const was = withPages(page('shop'), page('about'));
  const draft = withPages(page('about'), page('guide'));
  assert.equal(
    paths(withoutChanges(draft, was, ['page:guide'])),
    'home: about:about'
  );
  const back = withoutChanges(draft, was, ['page:shop']);
  // After Home, the page before it live, with what was on it.
  assert.equal(paths(back), 'home: shop:shop about:about guide:guide');
  assert.equal(back.pages[1].blocks[0].id, 'shop-1');
  // Every change's key gives the live version itself.
  const all = draftChanges(draft, was).map((change) => change.key);
  assert.deepEqual(withoutChanges(draft, was, all), was);
});

test('the order of pages goes back with an added page left where it is', () => {
  const was = withPages(page('shop'), page('about'));
  const draft = withPages(page('about'), page('guide'), page('shop'));
  assert.equal(
    paths(withoutChanges(draft, was, ['pages'])),
    'home: shop:shop guide:guide about:about'
  );
});

test('two pages never end up at one address', () => {
  const was = withPages(page('shop'));
  // Shop moved to /store, and a new page took /shop.
  const draft = withPages(page('shop', 'store'), page('new', 'shop'));
  assert.equal(
    paths(withoutChanges(draft, was, ['page:shop'])),
    'home: shop:store new:shop'
  );
  // Shop was removed, and a new page took its address.
  const without = withPages(page('new', 'shop'));
  assert.equal(
    paths(withoutChanges(without, was, ['page:shop'])),
    'home: shop:shop-2 new:shop'
  );
});

// Discard on one line of What changed (app#1062).

const keysOf = (draft: SiteSnapshot, from = live()) =>
  draftChanges(draft, from).map((change) => change.key);

const order = (snapshot: SiteSnapshot) =>
  snapshot.pages[0].blocks.map((block) => block.id).join(' ');

test('discarding one section’s change leaves the others as they are', () => {
  const draft = live();
  const [a, b, c] = draft.pages[0].blocks;
  draft.pages[0].blocks = [
    { ...a, props: { name: 'Sam Lee' } },
    b,
    { ...c, props: { text: 'Testing' } },
  ];
  draft.theme = { look: 'night' };
  const back = withoutChanges(draft, live(), ['block:c']);
  assert.deepEqual(keysOf(back), ['block:a', 'design']);
  assert.deepEqual(back.pages[0].blocks[2].props, { text: 'Hello' });
  assert.deepEqual(back.pages[0].blocks[0].props, { name: 'Sam Lee' });
  // The draft handed in is never changed.
  assert.deepEqual(draft.pages[0].blocks[2].props, { text: 'Testing' });
});

test('an added section is taken off and a removed one comes back in its place', () => {
  const draft = live();
  const [a, , c] = draft.pages[0].blocks;
  const d = { id: 'd', type: 'text', props: { text: 'New' } };
  draft.pages[0].blocks = [a, d, c];
  assert.deepEqual(keysOf(draft), ['block:d', 'block:b']);
  assert.equal(order(withoutChanges(draft, live(), ['block:d'])), 'a c');
  // Back after the section that came before it live, ahead of the new one.
  assert.equal(order(withoutChanges(draft, live(), ['block:b'])), 'a b d c');
  // The first section live comes back first.
  const headless = live();
  headless.pages[0].blocks = [d, c];
  assert.equal(order(withoutChanges(headless, live(), ['block:a'])), 'a d c');
  // Two removed in a row come back in their live order.
  const short = live();
  short.pages[0].blocks = [c];
  assert.equal(
    order(withoutChanges(short, live(), ['block:b', 'block:a'])),
    'a b c'
  );
});

test('discarding the order keeps an added section where it is', () => {
  const draft = live();
  const [a, b, c] = draft.pages[0].blocks;
  const d = { id: 'd', type: 'text', props: {} };
  draft.pages[0].blocks = [c, d, a, b];
  assert.deepEqual(keysOf(draft), ['block:d', 'order:home']);
  const back = withoutChanges(draft, live(), ['order:home']);
  assert.equal(order(back), 'a d b c');
  assert.deepEqual(keysOf(back), ['block:d']);
});

test('each other part is put back alone', () => {
  const from = live();
  from.pages[0].layouts = { tablet: [{ i: 'a', x: 0, y: 0, w: 5, h: 2 }] };
  from.legal = {
    footer: { note: 'Made by Sam' },
    terms: 'p0',
    contact: { email: 'old' },
  } as never;
  from.settings = { tagLinks: true, siteIcon: 'icon' };
  const draft = live();
  const [home] = draft.pages;
  home.layouts = { phone: [{ i: 'a', x: 0, y: 0, w: 2, h: 2 }] };
  home.frame = 'column';
  home.title = 'Start';
  home.shareTitle = 'Sam’s page';
  draft.theme = { look: 'night' };
  draft.legal = {
    footer: { note: 'Other' },
    terms: 'p1',
    contact: { email: 'new' },
  } as never;
  draft.settings = { tagLinks: false, barColor: '#000000' };
  const target = liveAsDraft(from, draft);
  const all = keysOf(draft, target);
  assert.deepEqual(all, [
    'layout:home:phone',
    'layout:home:tablet',
    'frame:home',
    'page:home',
    'sharing:home',
    'design',
    'footer',
    'policy-links',
    'sharing-look',
    'tag-links',
  ]);
  for (const key of all) {
    const back = withoutChanges(draft, target, [key]);
    assert.deepEqual(
      keysOf(back, target),
      all.filter((other) => other !== key),
      key
    );
    // The contact details buyers see are never put back.
    assert.deepEqual((back.legal as Record<string, unknown>).contact, {
      email: 'new',
    });
  }
  const footer = withoutChanges(draft, target, ['footer']);
  assert.deepEqual(footer.legal?.footer, { note: 'Made by Sam' });
  assert.equal((footer.legal as Record<string, unknown>).terms, 'p1');
  const links = withoutChanges(draft, target, ['policy-links']);
  assert.deepEqual(links.legal?.footer, { note: 'Other' });
  assert.equal((links.legal as Record<string, unknown>).terms, 'p0');
  const look = withoutChanges(draft, target, ['sharing-look']);
  assert.deepEqual(look.settings, { tagLinks: false, siteIcon: 'icon' });
  const tablet = withoutChanges(draft, target, ['layout:home:tablet']);
  assert.deepEqual(Object.keys(tablet.pages[0].layouts).sort(), [
    'phone',
    'tablet',
  ]);
  const phone = withoutChanges(draft, target, ['layout:home:phone']);
  assert.deepEqual(Object.keys(phone.pages[0].layouts), []);
});

test('a key that names no change is ignored, and every key gives the live version', () => {
  const draft = live();
  draft.pages[0].blocks.reverse();
  draft.pages[0].blocks[0].props = { text: 'Bye' };
  draft.theme = { look: 'night' };
  assert.deepEqual(
    withoutChanges(draft, live(), ['block:nope', 'order:other', 'x']),
    draft
  );
  assert.deepEqual(withoutChanges(draft, live(), keysOf(draft)), live());
});

test('any mix of changes: discarding some leaves exactly the rest', () => {
  // A small generator with a fixed seed, so a failure can be run again.
  let seed = 20261215;
  const random = (below: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % below;
  };
  for (let round = 0; round < 400; round++) {
    const draft = live();
    const [home] = draft.pages;
    for (let step = random(6) + 1; step > 0; step--) {
      const blocks = home.blocks;
      switch (random(9)) {
        case 0:
          blocks.splice(random(blocks.length + 1), 0, {
            id: `n${round}-${step}`,
            type: 'text',
            props: { text: 'New' },
          });
          break;
        case 1:
          if (blocks.length) blocks.splice(random(blocks.length), 1);
          break;
        case 2:
          if (blocks.length)
            blocks[random(blocks.length)].props = { text: `T${step}` };
          break;
        case 3:
          if (blocks.length > 1)
            blocks.push(...blocks.splice(random(blocks.length), 1));
          break;
        case 4:
          home.layouts = { phone: [{ i: 'a', x: 0, y: step, w: 2, h: 2 }] };
          break;
        case 5:
          draft.theme = { look: `look ${step}` };
          break;
        case 6:
          draft.legal = { ...draft.legal, footer: { note: `F${step}` } };
          break;
        case 7:
          home.title = `Title ${step}`;
          break;
        default:
          draft.settings = { tagLinks: true, barColor: `#00000${step}` };
      }
    }
    const all = keysOf(draft);
    const some = all.filter(() => random(2) === 0);
    const back = withoutChanges(draft, live(), some);
    assert.deepEqual(
      keysOf(back).sort(),
      all.filter((key) => !some.includes(key)).sort(),
      `round ${round}: discarding ${some.join(', ')} of ${all.join(', ')}`
    );
    assert.deepEqual(
      draftChanges(withoutChanges(draft, live(), all), live()),
      [],
      `round ${round}`
    );
    assert.equal(order(withoutChanges(draft, live(), all)), 'a b c');
  }
});

/** Four pages, with a section on each. */
const many = (): SiteSnapshot => {
  const from = live();
  return {
    ...from,
    pages: [
      from.pages[0],
      ...['shop', 'about', 'news'].map((id) => ({
        ...from.pages[0],
        id,
        path: id,
        title: id,
        hidden: id === 'about',
        blocks: [{ id: `${id}-1`, type: 'text', props: { text: id } }],
      })),
    ],
  };
};

/** `draft` with `id` as Home, as pageStore.makeHome leaves it. */
const withHome = (draft: SiteSnapshot, id: string): SiteSnapshot => {
  const next = draft.pages.find((page) => page.id === id)!;
  const rest = draft.pages.filter((page) => page.id !== id);
  return {
    ...draft,
    pages: [
      { ...next, path: '', hidden: false },
      ...rest.map((page) =>
        page.path === '' ? { ...page, path: 'page-home' } : page
      ),
    ],
  };
};

const addresses = (snapshot: SiteSnapshot) =>
  snapshot.pages.map((page) => `${page.id}=/${page.path}`).join(' ');

test('another Home is one change, and goes back as one (#22)', () => {
  const draft = withHome(many(), 'about');
  const changes = draftChanges(draft, many());
  assert.deepEqual(kinds(draft, many()), ['home home']);
  assert.equal(changesInWords(changes), 'which page is Home');
  assert.deepEqual(
    changedParts(changes).map((part) => part.what),
    ['pages', 'page:about', 'page:home']
  );
  assert.deepEqual(withoutChanges(draft, many(), ['home']), many());
  // What else changed stays: a name, and a page added.
  draft.pages[0].title = 'Me';
  draft.pages.push({ ...many().pages[1], id: 'new', path: 'new' });
  assert.deepEqual(kinds(draft, many()), [
    'page page:about',
    'page-added page:new',
    'home home',
  ]);
  const back = withoutChanges(draft, many(), ['home']);
  assert.equal(
    addresses(back),
    'home=/ shop=/shop about=/about news=/news new=/new'
  );
  assert.deepEqual(kinds(back, many()), [
    'page page:about',
    'page-added page:new',
  ]);
  // Only the name goes back: about stays Home.
  assert.deepEqual(
    kinds(withoutChanges(draft, many(), ['page:about']), many()),
    ['page-added page:new', 'home home']
  );
});

test('a site is never left without a Home, or with two (#22)', () => {
  // A new page is Home, and the old Home is taken off.
  const from = many();
  const start = many();
  start.pages.push({ ...start.pages[1], id: 'new', path: 'new', title: 'New' });
  const draft = withHome(start, 'new');
  draft.pages = draft.pages.filter((page) => page.id !== 'home');
  const keys = keysOf(draft, from);
  assert.deepEqual([...keys].sort(), ['home', 'page:home', 'page:new']);
  for (let mix = 0; mix < 2 ** keys.length; mix++) {
    const picked = keys.filter((_, at) => mix & (2 ** at));
    const back = withoutChanges(draft, from, picked);
    const homes = back.pages.filter((page) => page.path === '');
    assert.equal(homes.length, 1, picked.join());
    assert.equal(back.pages[0], homes[0], picked.join());
    const all = back.pages.map((page) => page.path);
    assert.equal(new Set(all).size, all.length, picked.join());
    for (const path of all.slice(1)) assert.match(path, /^[a-z0-9-]+$/);
  }
  assert.deepEqual(withoutChanges(draft, from, keys), from);
  assert.equal(
    addresses(withoutChanges(draft, from, ['home'])),
    'home=/ new=/new shop=/shop about=/about news=/news'
  );
});
