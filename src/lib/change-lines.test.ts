// What changed, line by line (app#1062): the words and the links on the
// Publish screen's list. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { SiteSnapshot } from './db.ts';

const { changeLines, lineName } = await import('./change-lines.ts');
const { draftChanges } = await import('./draft-changes.ts');

const live = (): SiteSnapshot => ({
  theme: { look: 'paper' },
  legal: { footer: { note: 'Made by Sam' } },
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
        { id: 'a', type: 'creator-header', props: { name: 'Sam Rivera' } },
        { id: 'b', type: 'link-list', props: { links: [] } },
        { id: 'c', type: 'text-block', props: { text: 'Open **daily**' } },
      ],
      layouts: {},
    },
  ],
});

const lines = (draft: SiteSnapshot) =>
  changeLines(draftChanges(draft, live()), draft, live());

test('a section’s line names it as the editor does, with what it holds', () => {
  const draft = live();
  const [a, , c] = draft.pages[0].blocks;
  draft.pages[0].blocks = [
    { ...a, props: { name: 'Sam R.' } },
    c,
    { id: 'd', type: 'text-block', props: { text: 'Just testing' } },
  ];
  assert.deepEqual(lines(draft), [
    {
      key: 'block:a',
      kind: 'section-changed',
      label: 'Profile',
      holds: 'Sam R.',
      what: 'Changed',
      see: 'edit?block=a',
    },
    {
      key: 'block:d',
      kind: 'section-added',
      label: 'Text',
      holds: 'Just testing',
      what: 'Added',
      see: 'edit?block=d',
    },
    // A removed section is named from the live version, and has nowhere
    // to be seen.
    {
      key: 'block:b',
      kind: 'section-removed',
      label: 'Links',
      what: 'Removed',
      see: null,
    },
  ]);
  assert.equal(lineName(lines(draft)[0]), 'Profile (Sam R.)');
  assert.equal(lineName(lines(draft)[2]), 'Links');
});

test('every other part has its own words and its own place to see it', () => {
  const draft = live();
  const [home] = draft.pages;
  home.blocks.reverse();
  home.layouts = {
    phone: [{ i: 'a', x: 0, y: 0, w: 2, h: 2 }],
    desktop: [{ i: 'a', x: 0, y: 0, w: 5, h: 2 }],
  };
  home.frame = 'column';
  home.title = 'Start';
  home.shareTitle = 'Sam’s page';
  draft.theme = { look: 'night' };
  draft.legal = { footer: { note: 'Other' }, terms: 'p1' } as never;
  draft.settings = { tagLinks: true, barColor: '#000000' };
  assert.deepEqual(
    lines(draft).map((line) => [line.label, line.what, line.see]),
    [
      ['Order of sections', 'Changed', 'edit'],
      ['Arrangement on phones', 'Changed', 'edit'],
      ['Arrangement on computers', 'Changed', 'edit'],
      ['Layout on tablets and computers', 'Changed', 'edit?tab=design'],
      ['Page name', 'Changed', 'settings?open=name#name'],
      ['Search and sharing words', 'Changed', 'settings?open=sharing#sharing'],
      ['Design', 'Changed', 'edit?tab=design'],
      ['Footer', 'Changed', 'settings?open=footer#footer'],
      ['Policy links', 'Changed', 'settings?open=policies#policies'],
      [
        'Sharing picture, site icon and browser bar colour',
        'Changed',
        'settings?open=sharing#sharing',
      ],
      ['Link tagging', 'Turned on', 'settings?open=more#tags'],
    ]
  );
  const off = live();
  off.settings = { tagLinks: true };
  const turnedOff = live();
  assert.equal(
    changeLines(draftChanges(turnedOff, off), turnedOff, off)[0].what,
    'Turned off'
  );
});

test('a section of a kind the app no longer offers still gets a line', () => {
  const draft = live();
  draft.pages[0].blocks.push({ id: 'z', type: 'long-gone', props: {} });
  assert.deepEqual(lines(draft), [
    {
      key: 'block:z',
      kind: 'section-added',
      label: 'long-gone',
      what: 'Added',
      see: 'edit?block=z',
    },
  ]);
});
