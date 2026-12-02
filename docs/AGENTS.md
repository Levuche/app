# AI agents

A creator can connect an AI agent (Claude, ChatGPT or any app that speaks
MCP) to Levuche and have it work on their pages, through the MCP server at
`https://app.levuche.com/mcp` (`app-dev.levuche.com/mcp` for dev). It is
built with Buildbase's agent kit (`@buildbase/sdk/mcp`).

## How an agent gets in

1. The agent reads `/.well-known/oauth-protected-resource/mcp`, which names
   Buildbase as the sign-in server and the permissions (`sites:read`,
   `sites:edit`). The app also serves Buildbase's own sign-in document at
   `/.well-known/oauth-authorization-server`. Nothing else under
   `/.well-known` is answered.
2. The creator signs in with Buildbase and allows the agent the
   permissions it asks for (consent is Buildbase's screen).
3. Buildbase calls `POST /api/agent/token` with the Levuche agent client's
   secret. The app mints the agent's token: signed with `SYSTEM_SECRET`, for
   `/mcp` only (its audience), lasting an hour, with the creator's
   Buildbase session sealed inside. Blocked accounts get none.
4. On every call to `/mcp` the token is checked (signature, audience,
   expiry), then `agent_revocations` (migration 0012): a token minted before
   the creator disconnected that agent is refused.
5. When the creator disconnects the agent, Buildbase calls
   `POST /api/agent/token/revoke` and the app notes the time.

Both secrets are Worker secrets ([DEPLOY.md](DEPLOY.md)). Until they are
set, `/mcp` answers 503 and the documents 404. The console steps are the
owner's (agent client, token and revoke addresses, the permissions on the
Agent readiness tab).

## What an agent can do

Each tool acts as the creator, through `src/lib/ops/access.ts`: `Actor`
(who, and through which agent) and `siteAccess` (the site, checked with
the creator's own Buildbase session, `not_found` for anyone else's). It
never reads the dashboard's cookie.

| Tool               | Permission   | Does                                                       |
| ------------------ | ------------ | ---------------------------------------------------------- |
| `list_sites`       | `sites:read` | The creator's pages: id, name, address, status, draft news |
| `get_page`         | `sites:read` | One page of a draft: its sections, in order, with settings |
| `get_user_profile` | (Buildbase)  | Who the agent is connected as                              |

A tool the agent has no permission for stays listed; calling it answers
403 `insufficient_scope`, and the agent asks the creator for it. Nothing an
agent does goes live: a page is published only when the creator presses
Publish in the app. Buildbase's other built-in tools (workspaces, billing)
are off.

## Testing

`src/lib/agent/agent.test.ts` (with `npm test`) covers access, the tools,
tokens and disconnecting. `e2e/agent.spec.ts` calls a local build's `/mcp`
with tokens minted with the test secret in `e2e/e2e.env`. On a deployed
Worker, `npx @buildbase/sdk agent doctor --url https://app-dev.levuche.com/mcp`
checks the sign-in documents and the tools.
