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
