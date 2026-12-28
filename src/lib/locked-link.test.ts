// Locked link (#513): what its lock asks for, and that the code and the
// link behind it never reach the page. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { LockedLink } = await import('@levuche/ui');
const { blockPanel, blockProblems, readyProps, savedProps, settingsProblems } =
  await import('./blocks.ts');
const { codeTarget, hiddenLinks, rightCode, unlockProps } =
  await import('./locked-link.ts');

const HREF = 'https://example.com/early-access';
const withCode = {
  label: 'Early access',
  mode: 'code',
  href: HREF,
  code: 'Clay 10',
};

test('the code is in the panel and saved, and never given to the page', () => {
  const names = blockPanel('locked-link')?.settings.map((one) => one.name);
  assert.ok(names?.includes('code'));
  assert.equal(savedProps('locked-link', withCode)?.code, 'Clay 10');
  assert.deepEqual(settingsProblems('locked-link', withCode), []);

  const { props, missing } = readyProps('locked-link', withCode);
  assert.deepEqual(missing, []);
  assert.equal('code' in props, false);
  assert.equal('href' in props, false);
  // Left over from before the lock was changed, it still stays out.
  const warning = readyProps('locked-link', { ...withCode, mode: 'warning' });
  assert.equal('code' in warning.props, false);
  assert.equal(warning.props.href, HREF);
});

test('a live page posts the code to itself, and never holds the link', () => {
  const draw = (state?: Parameters<typeof unlockProps>[2]) => {
    const { props } = readyProps('locked-link', withCode);
    return renderToStaticMarkup(
      createElement(
        LockedLink as Parameters<typeof createElement>[0],
        { ...props, ...unlockProps(props, 'b1', state) } as object
      )
    );
  };
  const html = draw();
  const [form] = /<form[^>]*>/.exec(html) ?? [''];
  assert.match(form, / method="post"/);
  assert.match(form, / action="\?unlock=b1#s-b1"/);
  assert.doesNotMatch(html, /early-access|Clay 10/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  // A wrong code opens the box again; another section's says nothing here.
  const wrong = draw({ blockId: 'b1', status: 'error' });
  assert.match(wrong, /<details[^>]* open/);
  assert.doesNotMatch(wrong, /early-access|Clay 10/);
  assert.equal(draw({ blockId: 'b2', status: 'error' }), html);
});

test('each lock asks only for what it needs', () => {
  const missing = (props: object) => readyProps('locked-link', props).missing;
  assert.deepEqual(missing({ label: 'A', mode: 'code' }), ['Link', 'Code']);
  assert.deepEqual(missing({ label: 'A', mode: 'age', href: HREF }), []);
  assert.deepEqual(missing({ label: 'A', mode: 'warning', href: HREF }), []);
  assert.deepEqual(missing({ label: 'A', mode: 'age' }), ['Link']);
  // A code opens a web page only.
  assert.deepEqual(
    blockProblems('locked-link', { ...withCode, href: 'mailto:a@example.com' }),
    ['Fill in a link that starts with https://.']
  );
  assert.equal(codeTarget({ href: 'javascript:alert(1)' }), null);
  assert.equal(codeTarget({ href: '#guides' }), null);
});

test('capital letters and outer spaces in a code don’t count', () => {
  assert.equal(rightCode(' clay 10 ', 'Clay 10'), true);
  assert.equal(rightCode('clay10', 'Clay 10'), false);
  assert.equal(rightCode('', ''), false);
  assert.equal(rightCode(null, 'Clay 10'), false);
  assert.equal(rightCode('x', undefined), false);
});

test('the Levuche team can read the links behind codes', () => {
  assert.deepEqual(
    hiddenLinks([
      { id: 'a', type: 'locked-link', props: withCode },
      { id: 'b', type: 'locked-link', props: { ...withCode, mode: 'age' } },
      { id: 'c', type: 'link-card', props: { href: HREF } },
      { id: 'd', type: 'locked-link', props: null },
    ]),
    [{ id: 'a', label: 'Early access', href: HREF }]
  );
});

test('Events asks for an event before it shows', () => {
  const event = { title: 'Open studio', date: 'Sat 6 Feb' };
  assert.deepEqual(readyProps('event-list', { title: 'Next' }).missing, [
    'Events',
  ]);
  assert.deepEqual(readyProps('event-list', { data: [event] }).missing, []);
});
