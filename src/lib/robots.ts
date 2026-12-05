import { AI_BOT_USER_AGENTS, robotsTxt } from '@buildbase/sdk';
import { PRODUCTION_APP_URL } from './site.ts';

/**
 * The public files an agent reads to find the MCP server and how to sign
 * in (docs/AGENTS.md): the discovery and sign-in documents, the server card,
 * the tool list, llms.txt, auth.md, the home page's Markdown and the
 * sitemap. Agent fetch tools obey robots.txt, so these must be allowed
 * (#320).
 */
export const AGENT_PATHS = [
  '/.well-known/',
  '/mcp/server-card',
  '/api/agent/tools',
  '/llms.txt',
  '/auth.md',
  '/index.md',
  '/sitemap.xml',
] as const;

/**
 * robots.txt for this copy of the app, as text. The app is for signed-in
 * creators, so nothing else is crawled. Only the production app lets
 * robots read the public agent files; app-dev, previews and test builds
 * disallow everything.
 *
 * The known AI crawlers (the SDK's AI_BOT_USER_AGENTS) get a group of their
 * own with the same rules, and Content-Signal says how the files may be
 * used: never for training, and nothing at all off production. Readiness
 * checkers (Buildbase's agent doctor, isitagentready.com) look for both.
 */
export function robotsFor(appUrl: string): string {
  const production = appUrl === PRODUCTION_APP_URL;
  const allow = production ? [...AGENT_PATHS] : [];
  return robotsTxt({
    siteUrl: appUrl,
    comment: production
      ? [
          'Levuche app: for signed-in creators. AI agents start at',
          `${appUrl}/llms.txt`,
        ]
      : ['Not the production app: nothing here is for robots.'],
    policies: [{ userAgent: '*', allow, disallow: ['/'] }],
    aiBots: [{ userAgent: [...AI_BOT_USER_AGENTS], allow, disallow: ['/'] }],
    contentSignals: {
      search: false,
      aiInput: production,
      aiTrain: false,
    },
    sitemaps: [`${appUrl}/sitemap.xml`],
  });
}
