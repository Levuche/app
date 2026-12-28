import assert from 'node:assert/strict';
import test from 'node:test';
import { canMake, givesLink, readCallSetup } from './call-links.ts';

const view = (over: Record<string, unknown> = {}) => ({
  available: { google: true, microsoft: false, zoom: true },
  connections: [{ provider: 'google', status: 'active' }],
  meeting: { provider: 'none', linkUrl: null },
  ...over,
});
const gives = (over: Record<string, unknown>) => {
  const setup = readCallSetup(view(over));
  assert.ok(setup);
  return givesLink(setup);
};

test('Buildbase’s answer is read, and anything else is refused', () => {
  assert.deepEqual(readCallSetup(view())?.active, ['google']);
  for (const wrong of [
    null,
    {},
    [],
    view({ meeting: { provider: 'pager', linkUrl: null } }),
    view({ connections: null }),
    view({ available: undefined }),
  ])
    assert.equal(readCallSetup(wrong), null);
});

test('a connection that stopped working, or an unknown one, isn’t active', () => {
  const setup = readCallSetup(
    view({
      connections: [
        { provider: 'google', status: 'error' },
        { provider: 'pager', status: 'active' },
        null,
      ],
    })
  );
  assert.deepEqual(setup?.active, []);
});

test('one link for every call gives each a link, only once it is there', () => {
  const linkUrl = 'https://meet.example.com/room';
  assert.equal(gives({ meeting: { provider: 'link', linkUrl } }), true);
  assert.equal(gives({ meeting: { provider: 'link', linkUrl: null } }), false);
  assert.equal(gives({ meeting: { provider: 'link', linkUrl: ' ' } }), false);
  // Left to each call, a kept link is not used.
  assert.equal(gives({ meeting: { provider: 'none', linkUrl } }), false);
});

test('a new link needs its account connected, working and offered', () => {
  const meet = { meeting: { provider: 'google_meet', linkUrl: null } };
  assert.equal(gives(meet), true);
  assert.equal(gives({ ...meet, connections: [] }), false);
  assert.equal(
    gives({ ...meet, connections: [{ provider: 'google', status: 'error' }] }),
    false
  );
  assert.equal(
    gives({
      ...meet,
      available: { google: false, microsoft: false, zoom: false },
    }),
    false
  );
  // Zoom's own account, not the calendar's.
  assert.equal(gives({ meeting: { provider: 'zoom', linkUrl: null } }), false);
});

test('a backup link stands in when a new one can’t be made', () => {
  assert.equal(
    gives({
      connections: [],
      meeting: { provider: 'zoom', linkUrl: 'https://meet.example.com/room' },
    }),
    true
  );
});

test('only a choice that needs an account can be out of reach', () => {
  const setup = readCallSetup(view());
  assert.ok(setup);
  assert.deepEqual(
    (['none', 'link', 'google_meet', 'microsoft_teams', 'zoom'] as const).map(
      (one) => canMake(setup, one)
    ),
    [true, true, true, false, false]
  );
});
