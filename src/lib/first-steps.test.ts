// The first steps on a site's overview (#25). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstSteps, hasOwnContent } from './first-steps.ts';
import { starterBlocks } from './starter.ts';

test("a new site's starting layout has nothing of the creator's own yet", () => {
  assert.equal(hasOwnContent(starterBlocks('Sam')), false);
  assert.equal(hasOwnContent([]), false);
  assert.equal(
    hasOwnContent([{ type: 'link-list', props: { links: [], title: '  ' } }]),
    false
  );
  // A link added and left empty isn't the creator's own yet.
  assert.equal(
    hasOwnContent([
      { type: 'link-list', props: { links: [{}, { label: ' ', href: '' }] } },
    ]),
    false
  );
});

test('"Add your links" opens the editor on the list of links', () => {
  const path = (blocks: { id?: string; type: string }[]) =>
    firstSteps({
      blocks: blocks.map((block) => ({ ...block, props: {} })),
      policies: 0,
      published: false,
    }).find((step) => step.id === 'links')?.path;
  assert.equal(
    path([
      { id: 'h', type: 'creator-header' },
      { id: 's', type: 'social-icons' },
      { id: 'l', type: 'link-list' },
    ]),
    '/edit?block=l'
  );
  assert.equal(
    path([
      { id: 'h', type: 'creator-header' },
      { id: 'v', type: 'video' },
    ]),
    '/edit?block=v'
  );
  assert.equal(path([{ type: 'creator-header' }]), '/edit');
});

test('a filled-in block counts, the header alone does not', () => {
  assert.equal(
    hasOwnContent([
      { type: 'creator-header', props: { name: 'Sam', bio: 'Hi' } },
    ]),
    false
  );
  assert.equal(
    hasOwnContent([
      { type: 'link-list', props: { links: [{ label: 'Shop', href: 'x' }] } },
    ]),
    true
  );
  assert.equal(
    hasOwnContent([{ type: 'video', props: { url: 'https://youtu.be/abc' } }]),
    true
  );
});

test('steps follow the site, and the address is always claimed', () => {
  const fresh = firstSteps({
    blocks: starterBlocks('Sam'),
    policies: 0,
    published: false,
  });
  assert.deepEqual(
    fresh.map((step) => [step.id, step.done]),
    [
      ['address', true],
      ['links', false],
      ['policies', false],
      ['publish', false],
    ]
  );
  const done = firstSteps({
    blocks: [{ type: 'social-icons', props: { links: ['x'] } }],
    policies: 2,
    published: true,
  });
  assert.ok(done.every((step) => step.done));
  assert.deepEqual(
    fresh.map((step) => step.path.replace(/\?block=.*/, '')),
    ['', '/edit', '/settings?open=policies#policies', '/publish']
  );
});
