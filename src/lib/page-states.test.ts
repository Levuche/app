// Page states on a live page (C14): the cookie a visitor's states are kept
// in, the links that turn them on and off, and the state a form section
// turns on. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const names = await import('./page-state-names.ts');
const {
  followStateLink,
  formState,
  siteStates,
  stateCookie,
  visitorStates,
  withFormState,
  withoutStateLink,
  stateNote,
  stateViews,
  showsInView,
} = await import('./page-states.ts');
const { readyProps } = await import('./blocks.ts');

test('the Worker’s names for a state’s link and cookie are ui’s', () => {
  assert.equal(names.STATE_QUERY, ui.STATE_QUERY);
  assert.equal(names.STATE_COOKIE, ui.STATE_COOKIE);
  assert.equal(names.hasStateCookie(null), false);
  assert.equal(names.hasStateCookie('theme=dark'), false);
  assert.equal(names.hasStateCookie('page_state='), false);
  assert.equal(names.hasStateCookie('a=1; page_state=answered'), true);
  assert.equal(names.hasStateCookie('page_state=answered'), true);
  assert.equal(names.hasStateCookie('my_page_state=answered'), false);
});

const pages = [
  {
    blocks: [
      { props: { title: 'Hi' } },
      { props: { showWhen: { state: 'answered', show: 'after' } } },
      { props: { setsState: 'Booked!' } },
      { props: { links: [{ href: '?state=-answered', label: 'Back' }] } },
    ],
  },
  { blocks: [{ props: { showWhen: { state: 'unlocked' } } }] },
];

test('a site’s states are every one its pages use', () => {
  assert.deepEqual(siteStates(pages).sort(), [
    'answered',
    'booked',
    'unlocked',
  ]);
  assert.deepEqual(siteStates([{ blocks: [{ props: {} }] }]), []);
});

test('a visitor’s states come from the cookie, made-up names left out', () => {
  assert.deepEqual(visitorStates(null), []);
  assert.deepEqual(visitorStates('page_state=answered.booked'), [
    'answered',
    'booked',
  ]);
  assert.deepEqual(visitorStates('page_state=<script>.answered'), ['answered']);
});

test('a state link turns a state on or off, keeping only ones the site uses', () => {
  const used = siteStates(pages);
  const at = (query: string) => new URL(`https://sam.levuche.page/${query}`);
  assert.deepEqual(followStateLink(at('?state=answered'), [], used), [
    'answered',
  ]);
  assert.deepEqual(
    followStateLink(at('?state=-answered'), ['answered', 'booked'], used),
    ['booked']
  );
  // Nothing changes: no cookie at all.
  assert.equal(
    followStateLink(at('?state=answered'), ['answered'], used),
    null
  );
  assert.equal(followStateLink(at('?state=made-up'), [], used), null);
  assert.equal(followStateLink(at('?other=1'), [], used), null);
  // A name the site no longer uses is cleared on the way.
  assert.deepEqual(followStateLink(at('?state=answered'), ['gone'], used), [
    'answered',
  ]);
  assert.equal(
    withoutStateLink(at('?state=answered&utm_source=x')),
    'https://sam.levuche.page/?utm_source=x'
  );
  assert.equal(
    withoutStateLink(new URL('https://sites-dev.levuche.com/sam/book?state=a')),
    'https://sites-dev.levuche.com/sam/book'
  );
});

test('the cookie is the site’s own, unread by scripts, and kept 180 days', () => {
  assert.equal(
    stateCookie(['answered'], 'https://sam.levuche.page'),
    'page_state=answered; Path=/; Max-Age=15552000; Secure; HttpOnly; SameSite=Lax'
  );
  // On the dev host each site is a path, so its cookie is kept to it.
  assert.equal(
    stateCookie(['a', 'b'], 'https://sites-dev.levuche.com/sam'),
    'page_state=a.b; Path=/sam; Max-Age=15552000; Secure; HttpOnly; SameSite=Lax'
  );
  // A preview link's states end with the link.
  assert.equal(
    stateCookie(['a'], 'https://levuche.page/preview/sam/code', 3600),
    'page_state=a; Path=/preview/sam/code; Max-Age=3600; Secure; HttpOnly; SameSite=Lax'
  );
  // No states left: the cookie is cleared.
  assert.equal(
    stateCookie([], 'http://localhost:8787/sam/'),
    'page_state=; Path=/sam; Max-Age=0; HttpOnly; SameSite=Lax'
  );
});

test('a form section turns on its state once its answers are in', () => {
  assert.equal(formState({ setsState: 'Booked!' }), 'booked');
  assert.equal(formState({ setsState: '  ' }), undefined);
  assert.equal(formState({}), undefined);
  assert.deepEqual(withFormState(['answered'], 'booked'), [
    'answered',
    'booked',
  ]);
  assert.deepEqual(withFormState(['booked'], 'booked'), ['booked']);
  const { props } = readyProps('form-section', {
    title: 'Book',
    fields: [{ label: 'Your name' }],
    setsState: 'booked',
  });
  assert.equal(props.setsState, 'booked');
});

test('a section’s showWhen is kept for the page, and left out when unset', () => {
  const kept = readyProps('featured-link', {
    title: 'Book a call',
    href: 'https://cal.example.com',
    showWhen: { state: 'answered', show: 'before' },
  });
  assert.deepEqual(kept.props.showWhen, { state: 'answered', show: 'before' });
  const plain = readyProps('featured-link', {
    title: 'Book a call',
    href: 'https://cal.example.com',
  });
  assert.equal('showWhen' in plain.props, false);
});

test('the editor says when a section shows, or the state a form turns on', () => {
  assert.equal(
    stateNote({ type: 'text', props: { showWhen: { state: 'answered' } } }),
    'Shows only once “answered” is on'
  );
  assert.equal(
    stateNote({
      type: 'text',
      props: { showWhen: { state: 'answered', show: 'before' } },
    }),
    'Shows only until “answered” is on'
  );
  assert.equal(
    stateNote({ type: 'form-section', props: { setsState: 'Booked' } }),
    'Turns on “booked” once sent'
  );
  assert.equal(stateNote({ type: 'text', props: { setsState: 'x' } }), null);
  assert.equal(stateNote({ type: 'text', props: {} }), null);
  assert.equal(stateNote({ type: 'text', props: null }), null);
});

test('an AI agent is told how to set a section’s state and a form’s', async () => {
  const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');
  type Schema = {
    properties: Record<
      string,
      { title?: string; description?: string; properties?: object }
    >;
  };
  const section = sectionSettingsSchema('featured-link') as Schema;
  assert.equal(
    section.properties.showWhen.title,
    'Show after a visitor action'
  );
  assert.match(section.properties.showWhen.description ?? '', /\?state=-/);
  assert.deepEqual(Object.keys(section.properties.showWhen.properties ?? {}), [
    'state',
    'show',
  ]);
  const form = sectionSettingsSchema('form-section') as Schema;
  assert.equal(form.properties.setsState.title, 'Then turn on a state');
});

test('the editor’s preview offers a view per state a section waits for', () => {
  assert.deepEqual(stateViews([{ props: { title: 'Hi' } }]), []);
  // A state only set, never waited for, changes nothing in the preview.
  assert.deepEqual(stateViews([{ props: { setsState: 'answered' } }]), []);
  const one = stateViews([
    { props: { showWhen: { state: 'answered', show: 'before' } } },
    { props: { showWhen: { state: 'answered' } } },
  ]);
  assert.deepEqual(
    one.map(({ value, label, states }) => [value, label, states]),
    [
      ['all', 'Every section', null],
      ['new', 'A new visitor', []],
      ['on:answered', 'Once “answered” is on', ['answered']],
    ]
  );
  const two = stateViews([
    { props: { showWhen: { state: 'answered' } } },
    { props: { showWhen: { state: 'Booked!' } } },
  ]);
  assert.deepEqual(
    two.map(({ value }) => value),
    ['all', 'new', 'on:answered', 'on:booked', 'every']
  );
  assert.deepEqual(two.at(-1)?.states, ['answered', 'booked']);
});

test('a view shows the sections a visitor with its states sees', () => {
  const after = { showWhen: { state: 'answered', show: 'after' } };
  const before = { showWhen: { state: 'answered', show: 'before' } };
  const always = { title: 'Hi' };
  for (const props of [after, before, always, null])
    assert.equal(showsInView(props, null), true);
  assert.equal(showsInView(after, { states: null }), true);
  assert.equal(showsInView(after, { states: [] }), false);
  assert.equal(showsInView(before, { states: [] }), true);
  assert.equal(showsInView(always, { states: [] }), true);
  assert.equal(showsInView(after, { states: ['answered'] }), true);
  assert.equal(showsInView(before, { states: ['answered'] }), false);
});
