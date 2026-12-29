/**
 * Public Buildbase settings, read by the server and the browser. All are safe
 * to expose (NEXT_PUBLIC_*); the client secret is server-only and is read
 * where it is used. The names match levuche.com's, which shares the org and
 * the session cookie with the app.
 */
export const buildbase = {
  serverUrl:
    process.env.NEXT_PUBLIC_BUILDBASE_SERVER_URL?.trim() ||
    'https://api.console.buildbase.app',
  orgId: process.env.NEXT_PUBLIC_BUILDBASE_ORG_ID?.trim() ?? '',
  /** A development environment's key; unset means production. */
  environment:
    process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT?.trim() || undefined,
  clientId: process.env.NEXT_PUBLIC_BUILDBASE_CLIENT_ID?.trim() ?? '',
  redirectUrl: process.env.NEXT_PUBLIC_BUILDBASE_REDIRECT_URL?.trim() ?? '',
};

/** Sign-in needs the org and the app's own sign-in client. */
export const isAuthConfigured = Boolean(
  /^[0-9a-f]{24}$/i.test(buildbase.orgId) &&
  buildbase.clientId &&
  buildbase.redirectUrl
);

/**
 * Whether creators can connect AI agents here (docs/AGENTS.md): the
 * Connected agents screen, its "Connect an agent" guide, the account menu's
 * AI agents and the help guide. On for the dev app once its agent client and
 * secrets are set up; production turns it on when its own are.
 */
export const agentsOn = process.env.NEXT_PUBLIC_AGENTS?.trim() === 'on';

/**
 * Whether the help guides on hearing about a page and on sending its events
 * to other apps show here (docs/DEPLOY.md, TEAM_NOTICES). On for the dev app;
 * production turns it on once TEAM_NOTICES and TEAM_SUMMARIES are on there,
 * so its help never promises what nobody gets.
 */
export const noticesOn = process.env.NEXT_PUBLIC_NOTICES?.trim() === 'on';
