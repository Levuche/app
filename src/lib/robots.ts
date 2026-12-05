import type { MetadataRoute } from 'next';
import { PRODUCTION_APP_URL } from './site.ts';

/**
 * The public files an agent reads to find the MCP server and how to sign
 * in (docs/AGENTS.md): the sign-in documents, the server card and the tool
 * list. Agent fetch tools obey robots.txt, so these must be allowed (#320).
 */
export const AGENT_PATHS = [
  '/.well-known/',
  '/mcp/server-card',
  '/api/agent/tools',
] as const;

/**
 * robots.txt for this copy of the app. The app is for signed-in creators,
 * so nothing else is crawled. Only the production app lets agents read the
 * public agent files; app-dev, previews and test builds disallow everything.
 */
export function robotsFor(appUrl: string): MetadataRoute.Robots {
  if (appUrl !== PRODUCTION_APP_URL) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: { userAgent: '*', allow: [...AGENT_PATHS], disallow: '/' },
  };
}
