/*
 * The documents an AI agent (or a readiness checker such as Buildbase's
 * agent doctor or isitagentready.com) reads to find the MCP server and learn
 * how to sign in, beside the ones the agent stack builds (docs/AGENTS.md,
 * "How an agent finds the server"): llms.txt, auth.md, the home page as
 * Markdown, security.txt, the sitemap, the agent skill, and the Link header
 * the home page sends.
 *
 * Plain text and data with no Next.js in it, so next.config.ts, the routes
 * and the tests (agent-discovery.test.ts) share it.
 */
import {
  formatLinkHeader,
  mcpDiscoveryLinks,
  securityTxt,
  siteDiscoveryLinks,
} from '@buildbase/sdk';

/** Where the MCP server answers (the same as MCP_PATH in agent/catalog.ts). */
const MCP = '/mcp';

/** What these documents need to know about the copy of the app. */
export interface DiscoverySite {
  /** The app's own address, without a trailing slash. */
  appUrl: string;
  /** The marketing website that goes with it. */
  websiteUrl: string;
  /** Whether the AI agents help guide is published (agentsOn). */
  helpGuide: boolean;
}

/**
 * The `Link` header the home page sends (RFC 8288), so an agent finds the
 * documents without guessing paths: agent.json, llms.txt, the sitemap, the
 * API catalog, the agent skills, the MCP server card, the sign-in documents
 * and auth.md. Relative, so it is right on every host (e2e/agent.spec.ts
 * checks every one answers).
 */
export const DISCOVERY_LINK_HEADER = formatLinkHeader([
  ...siteDiscoveryLinks({
    agentJson: true,
    llmsTxt: true,
    sitemap: true,
    apiCatalog: true,
    agentSkills: true,
  }),
  ...mcpDiscoveryLinks({ agentCard: false, authorizationServer: true }),
  { href: '/auth.md', rel: 'describedby', type: 'text/markdown' },
]);

/**
 * An Accept header that asks for Markdown (`text/markdown`, or the older
 * `text/x-markdown`), as a regular expression for a rewrite's `has` in
 * next.config.ts: such a request for the home page gets /index.md.
 */
export const MARKDOWN_ACCEPT = '.*text/(?:x-)?markdown.*';

/**
 * The session cookie's name, as `sessionCookieName` in @levuche/kit/server
 * gives it. next.config.ts can't import the kit, which ships TypeScript
 * source, so it is written out here: a request for the home page without
 * it gets the sign-in page. e2e/auth.spec.ts shows a session's home page is
 * the dashboard, which holds only while the two agree.
 */
export function signInCookieName(environment?: string): string {
  const key = environment?.trim();
  return key && key !== 'production' ? `bb-session-id-${key}` : 'bb-session-id';
}

/** The addresses the sitemap lists: the public files agents read first. */
export const SITEMAP_PATHS = ['/index.md', '/llms.txt', '/auth.md'] as const;

/** sitemap.xml, listing the public agent files. */
export function sitemapXml({ appUrl }: Pick<DiscoverySite, 'appUrl'>): string {
  const urls = SITEMAP_PATHS.map(
    (path) => `  <url>\n    <loc>${appUrl}${path}</loc>\n  </url>`
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** The lines every document shares: where the server is and what it does. */
function serverLinks({ appUrl }: DiscoverySite): string[] {
  return [
    `- [MCP server](${appUrl}${MCP}): Streamable HTTP. Builds and edits a creator's pages, with their permission. Changes stay in the creator's draft until they publish.`,
    `- [Sign-in for agents](${appUrl}/auth.md): OAuth 2.1; Buildbase signs the creator in and asks their consent.`,
    `- [MCP server card](${appUrl}/.well-known/mcp/server-card.json): the server's name, version and transport.`,
    `- [Tools and prompts](${appUrl}/api/agent/tools): every tool and prompt, as JSON, with the permission each needs.`,
  ];
}

function guideLinks({
  websiteUrl,
  helpGuide,
  appUrl,
}: DiscoverySite): string[] {
  return [
    ...(helpGuide
      ? [
          `- [AI agents help guide](${appUrl}/help/ai-agents): how a creator connects an agent, what it can do and what it asks them first.`,
        ]
      : []),
    `- [Levuche](${websiteUrl}): what Levuche is, pricing and examples.`,
  ];
}

/** llms.txt (llmstxt.org): what the app is and where an agent starts. */
export function llmsTxt(site: DiscoverySite): string {
  return [
    '# Levuche',
    '',
    `> The Levuche app, where creators build their page in their own brand, publish it and share it with one link. Every page in the app is for the signed-in creator; AI agents work on a creator's pages through the MCP server, once the creator allows it.`,
    '',
    '## MCP server',
    '',
    ...serverLinks(site),
    '',
    '## Guides',
    '',
    ...guideLinks(site),
    '',
  ].join('\n');
}

/** The home page as Markdown, for a request that asks for Markdown. */
export function homeMarkdown(site: DiscoverySite): string {
  return [
    '# Sign in to Levuche',
    '',
    // The sign-in screen's own line (sign-in-words.ts). Written out, since
    // next.config.ts loads this file and it imports nothing of the app's;
    // agent-discovery.test.ts holds the two together.
    `Build your page for free and pay once, when you publish. This is the Levuche app; every page here is for the signed-in creator. New here? Signing in creates your account.`,
    '',
    '## For AI agents',
    '',
    ...serverLinks(site),
    '',
    '## More',
    '',
    ...guideLinks(site),
    `- [llms.txt](${site.appUrl}/llms.txt)`,
    '',
  ].join('\n');
}

/**
 * auth.md: how an agent signs in to the MCP server. Its first heading
 * names the file, as the auth.md convention asks.
 */
export function authMd({ appUrl }: DiscoverySite): string {
  return [
    '# Levuche auth.md',
    '',
    'How an AI agent signs in to the Levuche MCP server and acts for a creator.',
    '',
    `- MCP server: ${appUrl}${MCP} (Streamable HTTP)`,
    `- Protected resource metadata (RFC 9728): ${appUrl}/.well-known/oauth-protected-resource${MCP}`,
    `- Authorization server metadata (RFC 8414): ${appUrl}/.well-known/oauth-authorization-server`,
    '',
    '## Signing in',
    '',
    `1. Call ${appUrl}${MCP} without a token. It answers 401 with a \`WWW-Authenticate\` header that names the protected resource metadata.`,
    '2. Read that metadata. It names the authorization server (Buildbase) and the permissions the server knows.',
    '3. Register as a client and start an OAuth 2.1 authorization code flow with PKCE, as the authorization server metadata describes. The creator signs in with Buildbase and allows what you ask for.',
    `4. Exchange the code for an access token, and send it as \`Authorization: Bearer <token>\` on every call to ${MCP}. A token works only for ${MCP} and lasts an hour.`,
    '',
    '## Permissions',
    '',
    "- `sites:read`: see the creator's pages, drafts, versions and short links.",
    '- `sites:edit`: change the draft (sections, pictures, design, policies).',
    '- `sites:live`, `sites:manage`, `sites:delete`, `sites:team` and `sites:billing`: publishing and other changes beyond the draft.',
    '',
    'The first sign-in asks for `sites:read`, `sites:edit`, `sites:live` and `sites:manage` (publishing, short links, policies, new pages, addresses and preview links, each waiting for the creator to confirm unless they allowed it). A tool that needs more stays listed; calling it asks the creator for that permission (step-up). Most changes beyond the draft wait for the creator to confirm them in Levuche, unless they chose to allow them.',
    '',
    '## Disconnecting',
    '',
    'A creator can disconnect an agent at any time from **AI agents** in the app. Its tokens stop working at once.',
    '',
  ].join('\n');
}

/** How long security.txt's Expires is set ahead (RFC 9116: under a year). */
const SECURITY_TXT_DAYS = 180;

/**
 * security.txt (RFC 9116): reports go through GitHub's private
 * vulnerability reporting, as SECURITY.md says. Expires is worked out from
 * `now`, so the file never goes stale.
 */
export function securityText(
  { appUrl }: Pick<DiscoverySite, 'appUrl'>,
  now = new Date()
): string {
  const expires = new Date(now.getTime() + SECURITY_TXT_DAYS * 86_400_000);
  expires.setUTCHours(0, 0, 0, 0);
  return securityTxt({
    contact: 'https://github.com/Levuche/app/security/advisories/new',
    expires: expires.toISOString(),
    preferredLanguages: 'en',
    canonical: `${appUrl}/.well-known/security.txt`,
    policy: 'https://github.com/Levuche/app/security/policy',
  });
}

/** The one agent skill (/.well-known/agent-skills/): working on a page. */
export function agentSkill({ appUrl }: Pick<DiscoverySite, 'appUrl'>) {
  return {
    name: 'levuche-page',
    description:
      "Build and edit a creator's Levuche page through the Levuche MCP server, then hand publishing back to them.",
    content: [
      '---',
      'name: levuche-page',
      "description: Build and edit a creator's Levuche page through the Levuche MCP server, then hand publishing back to them.",
      '---',
      '',
      '# Working on a Levuche page',
      '',
      `Connect to the MCP server at ${appUrl}${MCP}. It asks the creator to sign in and allow you (${appUrl}/auth.md).`,
      '',
      "1. `list_sites` finds the creator's pages; `get_page` shows one page of the draft with its sections. A site holds up to ten pages: `list_pages`, `add_page`, `copy_page`, `update_page` and `remove_page` work on them, and going live with several takes the creator buying them once.",
      '2. `get_section_catalog` lists the sections a page can hold with their settings in a few words. `get_section_schema` gives one section’s settings in full; send `look: true` for how it can look.',
      '3. `add_section`, `update_section`, `remove_section` and `reorder_sections` change the draft. `upload_picture` keeps a picture with the page; `set_design` changes its look.',
      '4. Make the page look like the creator’s own and work for every visitor: alt text that says what each picture shows, link words that say where they go, captions or a summary for videos with speech. Then `check_design` lists what to fix, with the tool for each; fix every high and medium finding.',
      '5. `publish_site` says what still needs a fix before the page can go live. Publishing, and other changes beyond the draft, wait for the creator to confirm them in Levuche unless they chose to allow them; `get_request` says what came of one.',
      '',
      'Nothing you change goes live until the creator publishes. Never ask the creator for passwords or payment details: buying always happens on their own checkout page.',
      '',
    ].join('\n'),
  };
}

/** A plain-text answer for one of these documents. */
export function textResponse(
  body: string,
  contentType: string,
  cacheControl = 'public, max-age=300'
): Response {
  return new Response(body, {
    headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl },
  });
}
