// The page check on Home (page-check.ts): each line open on a page that
// lacks it and ticked once it's there. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import type { PageSnapshot, SiteSnapshot } from './db.ts';
import type { PageCheckId } from './page-check.ts';
import { starterBlocks } from './starter.ts';

const { ENOUGH_LETTERS, ENOUGH_QUESTIONS, pageCheck } =
  await import('./page-check.ts');

const page = (
  blocks: { type: string; props: Record<string, unknown> }[],
  more: Partial<PageSnapshot> = {}
): PageSnapshot => ({
  id: 'home',
  path: '',
  title: 'Home',
  frame: 'column',
  hidden: false,
  shareTitle: null,
  shareDescription: null,
  layouts: {},
  blocks: blocks.map((block, at) => ({ id: `b${at}`, ...block })),
  ...more,
});
const header = (props: Record<string, unknown> = {}) => ({
  type: 'creator-header',
  props: { name: 'Mia Rao', tagline: 'Wedding photographer in Pune', ...props },
});
const social = {
  type: 'social-icons',
  props: { links: [{ href: 'https://instagram.example/mia', label: 'Insta' }] },
};
const faq = (count: number) => ({
  type: 'faq-list',
  props: {
    items: Array.from({ length: count }, (_, at) => ({
      question: `Question ${at}?`,
      answer: 'Yes.',
    })),
  },
});
const form = { type: 'contact-form', props: {} };

const check = (
  pages: PageSnapshot[],
  more: Partial<Parameters<typeof pageCheck>[0]> = {},
  draft: Partial<SiteSnapshot> = {}
) =>
  pageCheck({
    workspaceId: 'w1',
    handle: 'mia',
    draft: { theme: {}, pages, ...draft },
    written: [],
    hideFromSearch: false,
    morePages: false,
    ...more,
  });
const line = (items: ReturnType<typeof check>, id: PageCheckId) => {
  const found = items.find((item) => item.id === id);
  assert.ok(found, `${id} is on the list`);
  return found;
};

test('a new page has the lines to fill in open, each with a place to do it', () => {
  const items = check([page(starterBlocks('Mia Rao'))]);
  assert.deepEqual(
    items.map((item) => [item.id, item.done]),
    [
      ['search', true],
      ['intro', false],
      ['description', false],
      ['profiles', false],
      ['contact', false],
      ['pictures', true],
      ['readable', true],
      ['questions', false],
    ]
  );
  for (const item of items) assert.match(item.href, /^\/sites\/w1\//);
  assert.equal(line(items, 'intro').href, '/sites/w1/edit?block=b0');
  assert.equal(line(items, 'profiles').href, '/sites/w1/edit?block=b1');
  // No such section yet: the editor, where one is added.
  assert.equal(line(items, 'questions').href, '/sites/w1/edit');
});

test('a page with everything has every line ticked', () => {
  const items = check(
    [page([header(), social, form, faq(ENOUGH_QUESTIONS)])],
    {},
    { legal: { privacy: 'https://mia.example/privacy' } }
  );
  assert.deepEqual(
    items.filter((item) => !item.done).map((item) => item.id),
    []
  );
});

test('a page hidden from search says so, and opens the setting', () => {
  const found = line(
    check([page([header()])], { hideFromSearch: true }),
    'search'
  );
  assert.equal(found.done, false);
  assert.equal(found.href, '/sites/w1/settings?open=search#search');
});

test('a description counts when there is one to show, and names the page without', () => {
  const home = page([header()]);
  const shop = page([{ type: 'link-list', props: { links: [] } }], {
    id: 'p2',
    path: 'shop',
    title: 'Shop',
  });
  assert.equal(line(check([home]), 'description').done, true);
  const open = line(check([home, shop]), 'description');
  assert.equal(open.done, false);
  assert.match(open.what, /^“Shop” has none\./);
  assert.equal(open.href, '/sites/w1/edit?page=p2');
  // Its own words are used when it has some, and a link-only page is left out.
  assert.equal(
    line(check([home, { ...shop, shareDescription: 'Prints' }]), 'description')
      .done,
    true
  );
  assert.equal(
    line(check([home, { ...shop, hidden: true }]), 'description').done,
    true
  );
});

test('a form, a message button, a contact card or an email link is a way to reach you', () => {
  const contact = (block: { type: string; props: Record<string, unknown> }) =>
    line(check([page([header(), block])]), 'contact').done;
  assert.equal(contact(form), true);
  assert.equal(
    contact({
      type: 'message-card',
      props: { channel: 'email', to: 'a@b.example' },
    }),
    true
  );
  assert.equal(contact({ type: 'message-card', props: {} }), false);
  assert.equal(
    contact({
      type: 'save-contact',
      props: { contact: { name: 'Mia', phone: '+15550100' } },
    }),
    true
  );
  assert.equal(
    contact({ type: 'save-contact', props: { contact: { name: 'Mia' } } }),
    false
  );
  assert.equal(
    contact({
      type: 'link-list',
      props: { links: [{ label: 'Email me', href: 'mailto:a@b.example' }] },
    }),
    true
  );
  assert.equal(contact(social), false);
  assert.equal(
    contact({
      type: 'link-list',
      props: { links: [{ label: 'x', href: 'mailto:' }] },
    }),
    false
  );
});

test('a picture with no words opens its own setting', () => {
  const found = line(
    check([
      page([
        header(),
        {
          type: 'social-card',
          props: {
            platform: 'instagram',
            handle: 'mia',
            tile: '2x2',
            pictures: [{ src: 'https://x.example/a.png' }],
          },
        },
      ]),
    ]),
    'pictures'
  );
  assert.equal(found.done, false);
  assert.match(found.what, /^1 picture has no words\./);
  assert.match(found.href, /\/edit\?block=b1&setting=pictures\.0\.alt$/);
});

test('a Privacy policy is asked for only when the page takes details', () => {
  const has = (items: ReturnType<typeof check>) =>
    items.some((item) => item.id === 'privacy');
  assert.equal(has(check([page([header()])])), false);
  const asks = [page([header(), form])];
  assert.equal(line(check(asks), 'privacy').done, false);
  assert.equal(
    line(
      check(asks, {}, { legal: { privacy: 'https://mia.example/privacy' } }),
      'privacy'
    ).done,
    true
  );
});

test('questions count only with their answers', () => {
  const found = line(
    check([
      page([
        header(),
        faq(ENOUGH_QUESTIONS - 1),
        {
          type: 'faq-list',
          props: { items: [{ question: 'And this?', answer: ' ' }, null] },
        },
      ]),
    ]),
    'questions'
  );
  assert.equal(found.done, false);
  assert.match(found.what, /^You have 2\./);
  assert.equal(found.action, 'Add more');
  assert.equal(found.href, '/sites/w1/edit?block=b1');
});

test('a page to read is asked for only of a site with several pages', () => {
  const home = page([header()]);
  const about = (text: string) =>
    page(
      [{ type: 'text-block', props: { text, customCss: 'a'.repeat(999) } }],
      {
        id: 'p2',
        path: 'about',
        title: 'About',
      }
    );
  const has = (items: ReturnType<typeof check>) =>
    items.some((item) => item.id === 'more');
  assert.equal(has(check([home])), false);
  assert.equal(line(check([home], { morePages: true }), 'more').done, false);
  assert.equal(line(check([home, about('Hello.')]), 'more').done, false);
  assert.equal(
    line(check([home, about('word '.repeat(ENOUGH_LETTERS / 4))]), 'more').done,
    true
  );
});
