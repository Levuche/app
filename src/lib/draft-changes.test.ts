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
  samePages,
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

test('pages match only when both hold the same ones', () => {
  const two = live();
  two.pages.push({ ...two.pages[0], id: 'about', path: 'about' });
  assert.equal(samePages(live(), live()), true);
  assert.equal(samePages(live(), two), false);
  // A page the draft no longer has is left out of what's written back.
  assert.deepEqual(
    liveAsDraft(two, live()).pages.map((page) => page.id),
    ['home']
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
