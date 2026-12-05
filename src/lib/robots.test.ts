// robots.txt (#320). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_BOT_USER_AGENTS } from '@buildbase/sdk';
import { AGENT_PATHS, robotsFor } from './robots.ts';

interface Group {
  agents: string[];
  allow: string[];
  disallow: string[];
}

/** robots.txt's groups (RFC 9309): User-agent lines, then their rules. */
function groups(text: string): Group[] {
  const found: Group[] = [];
  let current: Group | undefined;
  let rules = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const match = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, field, value] = match;
    const key = field.toLowerCase();
    if (key === 'user-agent') {
      if (!current || rules) {
        current = { agents: [], allow: [], disallow: [] };
        found.push(current);
        rules = false;
      }
      current.agents.push(value);
    } else if (current && (key === 'allow' || key === 'disallow')) {
      rules = true;
      current[key].push(value);
    }
  }
  return found;
}

/**
 * Whether a robot that obeys robots.txt may fetch `path` (RFC 9309, plain
 * prefixes): its own group, else `*`; the longest matching rule wins, and
 * Allow wins a tie.
 */
function allowed(text: string, agent: string, path: string): boolean {
  const all = groups(text);
  const group =
    all.find((g) => g.agents.includes(agent)) ??
    all.find((g) => g.agents.includes('*'));
  assert.ok(group, `a group for ${agent}`);
  const longest = (paths: string[]) =>
    Math.max(
      -1,
      ...paths.filter((p) => path.startsWith(p)).map((p) => p.length)
    );
  return longest(group.allow) >= longest(group.disallow);
}

/** What an agent reads to find the server and how to sign in. */
const AGENT_FILES = [
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server',
  '/.well-known/mcp/server-card.json',
  '/.well-known/agent-skills/index.json',
  '/.well-known/security.txt',
  '/mcp/server-card',
  '/api/agent/tools',
  '/llms.txt',
  '/auth.md',
  '/index.md',
  '/sitemap.xml',
];

/** The dashboard and everything else stays out. */
const PRIVATE = [
  '/',
  '/sites/',
  '/sites/abc/edit',
  '/sign-in',
  '/mcp',
  '/api/agent/token',
  '/api/agent/token/revoke',
  '/draft/abc',
];

/** Every robot the file names: `*` and the known AI crawlers. */
const ROBOTS = ['*', ...AI_BOT_USER_AGENTS];

test('the production app lets agents read the public agent files', () => {
  const robots = robotsFor('https://app.levuche.com');
  for (const agent of ROBOTS) {
    for (const path of AGENT_FILES) {
      assert.equal(allowed(robots, agent, path), true, `${agent} ${path}`);
    }
    for (const path of PRIVATE) {
      assert.equal(allowed(robots, agent, path), false, `${agent} ${path}`);
    }
  }
  assert.ok(AGENT_PATHS.every((path) => robots.includes(`Allow: ${path}\n`)));
  assert.match(
    robots,
    /^Content-Signal: search=no, ai-input=yes, ai-train=no$/m
  );
  assert.match(robots, /^Sitemap: https:\/\/app\.levuche\.com\/sitemap\.xml$/m);
});

test('the known AI crawlers are named, as readiness checkers expect', () => {
  const names = groups(robotsFor('https://app.levuche.com')).flatMap(
    (g) => g.agents
  );
  for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot']) {
    assert.ok(names.includes(bot), bot);
  }
});

test('app-dev, previews and test builds keep every robot out', () => {
  for (const app of [
    'https://app-dev.levuche.com',
    'https://pr-320-levuche-app-dev.levuche-com.workers.dev',
    'http://localhost:3100',
  ]) {
    const robots = robotsFor(app);
    for (const agent of ROBOTS) {
      for (const path of [...AGENT_FILES, ...PRIVATE]) {
        assert.equal(
          allowed(robots, agent, path),
          false,
          `${app} ${agent} ${path}`
        );
      }
    }
    assert.doesNotMatch(robots, /^Allow:/m, app);
    assert.match(
      robots,
      /^Content-Signal: search=no, ai-input=no, ai-train=no$/m,
      app
    );
  }
});
