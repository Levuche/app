'use client';

import type { WebMcpTool } from '@buildbase/sdk';
import { WebMcpTools } from '@buildbase/sdk/react';
import { appUrl, websiteUrl } from '@/lib/site';

/**
 * The WebMCP tools the app offers an AI agent working in the creator's
 * browser (docs/AGENTS.md): where the MCP server is, the app's guide for
 * agents, and the sign-in page. None of them reads or changes a page:
 * that is the MCP server's, with the creator's permission, so a tab that
 * happens to be signed in hands an agent nothing extra.
 */
const TOOLS: WebMcpTool[] = [
  {
    name: 'get_levuche_mcp_server',
    description:
      "Where Levuche's MCP server is and how an agent connects to it to build and edit a creator's page.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Levuche MCP server', readOnlyHint: true },
    execute: () => ({
      endpoint: `${appUrl}/mcp`,
      transport: 'streamable-http',
      serverCard: `${appUrl}/mcp/server-card`,
      signIn: `${appUrl}/auth.md`,
      tools: `${appUrl}/api/agent/tools`,
      setupGuide: `${websiteUrl}/agents`,
    }),
  },
  {
    name: 'read_levuche_agent_guide',
    description:
      "Read the app's guide for AI agents (llms.txt): what Levuche is, where the MCP server and its sign-in documents are.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Guide for agents', readOnlyHint: true },
    execute: async () => {
      const response = await fetch('/llms.txt');
      return response.ok
        ? await response.text()
        : { error: `/llms.txt answered ${response.status}.` };
    },
  },
  {
    name: 'open_levuche_sign_in',
    description:
      'Open the Levuche sign-in page in this tab, so the creator can sign in.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Open sign-in', readOnlyHint: true },
    execute: () => {
      window.location.assign('/sign-in');
      return { opened: '/sign-in' };
    },
  },
];

/**
 * Registers the tools with the browser on every page (WebMCP,
 * `document.modelContext.registerTool`), so an agent in the creator's
 * browser, and readiness checkers, find them. Does nothing in a browser
 * without WebMCP.
 */
export function LevucheWebMcpTools() {
  return <WebMcpTools tools={TOOLS} />;
}
