import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SiteSnapshot } from './db.ts';

const { blockProblems } = await import('./blocks.ts');
const { linkName, publishProblems } = await import('./publish.ts');

const heading = (id: string, name: string) => ({
  id,
  type: 'section-heading',
  props: { title: `About ${id}`, id: name },
});

const draft = (
  ...pages: { id: string; blocks: ReturnType<typeof heading>[] }[]
): SiteSnapshot =>
  ({
    theme: {},
    legal: {},
    pages: pages.map((page) => ({ ...page, title: page.id, slug: page.id })),
  }) as unknown as SiteSnapshot;

test('a section’s name for links is read as the live page writes it', () => {
  assert.equal(linkName('section-heading', { id: 'Our Story!' }), 'our-story');
  assert.equal(linkName('section-heading', { id: '' }), '');
  assert.equal(linkName('section-heading', {}), '');
  // Sections with no name for links never clash.
  assert.equal(linkName('link-list', { id: 'links' }), '');
});

test('a second section with the same name for links needs a fix', () => {
  const fixes = publishProblems(
    draft({
      id: 'home',
      blocks: [heading('a', 'About me'), heading('b', 'about-me')],
    })
  );
  assert.deepEqual(
    fixes.map((fix) => [fix.blockId, fix.problems]),
    [
      [
        'b',
        [
          '“#about-me” already takes visitors to another section on this page. Give this one another name for links.',
        ],
      ],
    ]
  );
});

test('the same name on two pages, or two different names, is fine', () => {
  assert.deepEqual(
    publishProblems(
      draft(
        { id: 'home', blocks: [heading('a', 'about'), heading('b', 'work')] },
        { id: 'more', blocks: [heading('c', 'about')] }
      )
    ),
    []
  );
});

test('an empty name for links never clashes', () => {
  assert.deepEqual(
    publishProblems(
      draft({ id: 'home', blocks: [heading('a', ''), heading('b', '  ')] })
    ),
    []
  );
});

test('an unfinished item in a section’s only list is named without "in …"', () => {
  assert.ok(
    blockProblems('social-icons', {
      links: [{ label: 'x' }],
    }).includes('Finish or remove the unfinished account.')
  );
});

test('more than one unfinished item gets a plain plural', () => {
  const problems = blockProblems('social-icons', {
    links: [{ label: 'x' }, { label: 'y' }],
  });
  assert.ok(problems.includes('Finish or remove 2 unfinished accounts.'));
});
