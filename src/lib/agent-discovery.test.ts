// The agent discovery documents (src/lib/agent-discovery.ts). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  agentSkill,
  authMd,
  DISCOVERY_LINK_HEADER,
  type DiscoverySite,
  homeMarkdown,
  llmsTxt,
  MARKDOWN_ACCEPT,
  securityText,
  signInCookieName,
  sitemapXml,
} from './agent-discovery.ts';
import { SIGN_IN_LEAD } from './sign-in-words.ts';
import '../test/load-ui.ts';

// The catalog reaches @levuche/ui, so it comes in after load-ui.ts.
const { agentTools, MCP_PATH } = await import('./agent/catalog.ts');

const site: DiscoverySite = {
  appUrl: 'https://app.levuche.com',
  websiteUrl: 'https://levuche.com',
  helpGuide: true,
};

// The kit's sessionCookieName gives the same (Node can't load the kit's
// TypeScript here); e2e/auth.spec.ts shows a session's home page is the
// dashboard, which only holds while the two agree.
test('the session cookie name is the one sign-in sets', () => {
  assert.equal(signInCookieName(undefined), 'bb-session-id');
  assert.equal(signInCookieName(''), 'bb-session-id');
  assert.equal(signInCookieName('production'), 'bb-session-id');
  assert.equal(signInCookieName('testtest'), 'bb-session-id-testtest');
  assert.equal(signInCookieName(' dev '), 'bb-session-id-dev');
});

test('the Link header names the documents readiness checkers look for', () => {
  for (const rel of [
    'agent',
    'service-doc',
    'llms-txt',
    'sitemap',
    'api-catalog',
    'agent-skills',
    'mcp-server',
    'describedby',
  ]) {
    assert.match(DISCOVERY_LINK_HEADER, new RegExp(`rel="${rel}"`), rel);
  }
  // Relative, so it is right on app-dev and previews too.
  assert.doesNotMatch(DISCOVERY_LINK_HEADER, /<https?:/);
});

test('a request that asks for Markdown is told apart', () => {
  const asks = new RegExp(`^${MARKDOWN_ACCEPT}$`);
  assert.match('text/markdown', asks);
  assert.match('text/markdown, text/html;q=0.9', asks);
  assert.match('text/x-markdown', asks);
  assert.doesNotMatch('text/html,application/xhtml+xml,*/*;q=0.8', asks);
});

test('llms.txt, auth.md and the home page name the server', () => {
  const endpoint = `${site.appUrl}${MCP_PATH}`;
  const llms = llmsTxt(site);
  assert.match(llms, /^# Levuche\n\n> /);
  assert.ok(llms.includes(`[MCP server](${endpoint})`));
  assert.ok(llms.includes(`${site.appUrl}/help/ai-agents`));
  assert.ok(!llmsTxt({ ...site, helpGuide: false }).includes('/help/'));

  const auth = authMd(site);
  assert.match(auth, /^# Levuche auth\.md$/m);
  assert.ok(
    auth.includes(`${site.appUrl}/.well-known/oauth-protected-resource/mcp`)
  );
  for (const scope of [
    'sites:read',
    'sites:edit',
    'sites:live',
    'sites:manage',
  ]) {
    assert.ok(auth.includes(`\`${scope}\``), scope);
  }

  assert.match(homeMarkdown(site), /^# Sign in to Levuche$/m);
  assert.ok(homeMarkdown(site).includes(endpoint));
  // The sign-in screen's own line (#691): free to build, paid at publish.
  assert.equal(
    SIGN_IN_LEAD,
    'Build your page for free and pay once, when you publish.'
  );
  assert.ok(homeMarkdown(site).includes(SIGN_IN_LEAD));
});

test('the sitemap lists the public agent files', () => {
  const xml = sitemapXml(site);
  assert.ok(xml.startsWith('<?xml'));
  for (const path of ['/index.md', '/llms.txt', '/auth.md']) {
    assert.ok(xml.includes(`<loc>${site.appUrl}${path}</loc>`), path);
  }
});

test('security.txt has a contact and expires within a year', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const text = securityText(site, now);
  assert.match(
    text,
    /^Contact: https:\/\/github\.com\/Levuche\/app\/security\/advisories\/new$/m
  );
  assert.match(
    text,
    /^Canonical: https:\/\/app\.levuche\.com\/\.well-known\/security\.txt$/m
  );
  const expires = /^Expires: (.+)$/m.exec(text)?.[1];
  assert.ok(expires);
  const days = (Date.parse(expires) - now.getTime()) / 86_400_000;
  assert.ok(days > 30 && days < 365, String(days));
});

test("the agent skill names only the server's own tools", () => {
  const skill = agentSkill(site);
  assert.match(skill.name, /^[a-z0-9-]+$/);
  assert.match(skill.content, new RegExp(`^---\\nname: ${skill.name}\\n`));
  const tools = new Set(agentTools.map((tool) => tool.name));
  const named = [...skill.content.matchAll(/`([a-z_]+)`/g)].map(([, n]) => n);
  assert.ok(named.length > 5);
  for (const name of named) assert.ok(tools.has(name), name);
});
