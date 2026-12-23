// A part of a screen whose code comes only when it's needed. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-app.ts';

const { createElement } = await import('react');
const { renderToReadableStream, renderToStaticMarkup } =
  await import('react-dom/server');
const { onDemand } = await import('./on-demand.tsx');

const Big = ({ name }: { name: string }) =>
  createElement('p', null, `Big ${name}`);
const Waiting = ({ name }: { name: string }) =>
  createElement('p', null, `Loading ${name}`);

/** The whole answer, with everything it waited for. */
async function finished(element: React.ReactElement) {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
}

test('it draws its waiting state, then the part', async () => {
  const Part = onDemand(async () => Big, Waiting);
  const element = createElement(Part, { name: 'text box' });
  assert.match(renderToStaticMarkup(element), /Loading text box/);
  assert.match(await finished(element), /Big text box/);
});

test('loaded ahead, it draws at once with no waiting state', async () => {
  let asked = 0;
  const Part = onDemand(async () => {
    asked += 1;
    return Big;
  }, Waiting);
  await Part.load();
  const html = renderToStaticMarkup(createElement(Part, { name: 'list' }));
  assert.match(html, /Big list/);
  assert.doesNotMatch(html, /Loading/);
  assert.equal(asked, 1);
});

test('a failed download says so in place and breaks nothing around it', async () => {
  const Part = onDemand<{ name: string }>(
    () => Promise.reject(new Error('offline')),
    Waiting
  );
  const html = await finished(
    createElement(
      'main',
      null,
      'What was typed',
      createElement(Part, { name: 'part' })
    )
  );
  assert.match(html, /What was typed/);
  assert.match(html, /This part couldn’t load/);
});

test('a failed try ahead of time is quiet, and it tries again when drawn', async () => {
  let online = false;
  const Part = onDemand(
    () => (online ? Promise.resolve(Big) : Promise.reject(new Error('off'))),
    Waiting
  );
  await Part.load();
  online = true;
  assert.match(
    await finished(createElement(Part, { name: 'again' })),
    /Big again/
  );
});
