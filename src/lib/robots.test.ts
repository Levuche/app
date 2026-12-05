// robots.txt (#320). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MetadataRoute } from 'next';
import { AGENT_PATHS, robotsFor } from './robots.ts';

const list = (value: string | string[] = []) => [value].flat();

/**
 * Whether a robot that obeys robots.txt may fetch `path` (RFC 9309, plain
 * prefixes): the longest matching rule wins, and Allow wins a tie.
 */
function allowed(robots: MetadataRoute.Robots, path: string): boolean {
  const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
  const rule = rules.find((r) => list(r.userAgent).includes('*'));
  assert.ok(rule, 'a rule for every robot');
  const longest = (paths: string[]) => {
    const matches = paths.filter((p) => path.startsWith(p));
    return Math.max(-1, ...matches.map((p) => p.length));
  };
  return longest(list(rule.allow)) >= longest(list(rule.disallow));
}

/** What an agent reads to find the server and how to sign in. */
const AGENT_FILES = [
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server',
  '/mcp/server-card',
  '/api/agent/tools',
];

/** The dashboard and everything else stays out. */
const PRIVATE = [
  '/',
  '/sites/',
  '/sites/abc/edit',
  '/mcp',
  '/api/agent/token',
  '/api/agent/token/revoke',
  '/draft/abc',
];

test('the production app lets agents read the public agent files', () => {
  const robots = robotsFor('https://app.levuche.com');
  assert.deepEqual(robots, {
    rules: { userAgent: '*', allow: [...AGENT_PATHS], disallow: '/' },
  });
  for (const path of AGENT_FILES) {
    assert.equal(allowed(robots, path), true, path);
  }
  for (const path of PRIVATE) {
    assert.equal(allowed(robots, path), false, path);
  }
});

test('app-dev, previews and test builds keep every robot out', () => {
  const closed = { rules: { userAgent: '*', disallow: '/' } };
  for (const app of [
    'https://app-dev.levuche.com',
    'https://pr-320-levuche-app-dev.levuche-com.workers.dev',
    'http://localhost:3100',
  ]) {
    const robots = robotsFor(app);
    assert.deepEqual(robots, closed, app);
    for (const path of [...AGENT_FILES, ...PRIVATE]) {
      assert.equal(allowed(robots, path), false, `${app}${path}`);
    }
  }
});
