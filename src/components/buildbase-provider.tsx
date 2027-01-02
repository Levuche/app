'use client';

import { ApiVersion, type IWorkspace } from '@buildbase/sdk';
import {
  CookieBanner,
  SaaSOSProvider,
  useSaaSAuth,
} from '@buildbase/sdk/react';
import { captureReferral } from '@buildbase/sdk/tracking';
import { buildbaseEnvironmentId } from '@levuche/kit';
import { loadConnectAndInitialize } from '@stripe/connect-js/pure';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { NewRelicUser } from '@/components/new-relic-user';
import { PrivacySignal } from '@/components/privacy-signal';
import { useConsentCategories } from '@/hooks/use-consent-categories';
import { agentsOn, buildbase, isAuthConfigured } from '@/lib/buildbase-config';
import { GUEST_HIDDEN_SCREENS, isGuest } from '@/lib/guest';
import { isPrivatePath } from '@/lib/private-paths';
import { readSession } from '@/lib/read-session';
import { appUrl, site } from '@/lib/site';

const json = { 'Content-Type': 'application/json' };

/**
 * Buildbase's own screens, trimmed to how the app uses workspaces: a site is
 * made through the app (src/app/(app)/(main)/new) and deleted through #26, so the
 * switcher's "Create workspace" and the settings' danger zone are hidden,
 * and no plan picker opens by itself (a page is bought on its own, #19).
 * Connected agents shows only where agents can connect (`agentsOn`).
 * Permissions is hidden too: every page has the same roles (docs/ROLES.md),
 * so a page never changes what a role may do on its own. Webhooks (SDK 1.26)
 * is hidden as well: a page sends its events from Settings > Other apps
 * (src/lib/event-sends.ts), and a second list of addresses would hold none
 * of them, since Levuche sends Buildbase no events of its own. The members
 * screen lists every invitation with its answer (Accepted, Declined…) and
 * the role it was sent with, so its heading says "Invitations" rather than
 * "Pending invitations" (#441); a member's role now is in the list above.
 * The heading over the member count is "Members": the SDK reads it to screen
 * readers without saying whether seats have a price, so its own words came
 * out as a raw message (#1266), and teams here have no seat price.
 */
const ui = {
  messages: {
    users: { invitations: { title: 'Invitations' }, seatHeading: 'Members' },
    // Selling > Bookings (#372): the button reads "Cancel booking", so its
    // name says those words too, for people who speak to press it.
    bookings: { seller: { cancelOne: 'Cancel booking: {name}' } },
    // Settings > Selling spoke of "This app" (app#817).
    selling: {
      tax: {
        description:
          'Levuche lets you choose whether Stripe Tax works out the tax on your sales and adds it at checkout, on your own Stripe account.',
        errors: {
          notSellerChoice:
            'Levuche now sets the tax on every sale itself, so there is nothing to choose here.',
        },
      },
    },
  },
  workspaceSwitcher: { createButton: false },
  settings: {
    sections: {
      danger: false,
      permissions: false,
      webhooks: false,
      'connected-agents': agentsOn,
    },
  },
  behavior: { autoOpenPlanDialog: false },
};

/** The same for a guest, without the screens that wait for an email. */
const guestUi = {
  ...ui,
  settings: {
    ...ui.settings,
    sections: { ...ui.settings.sections, ...GUEST_HIDDEN_SCREENS },
  },
};

/**
 * Tells the provider above it whether the signed-in person is a guest, by
 * Buildbase's own profile, so its settings hide what a guest can't use yet
 * (#1262, #1263, #1274). It changes back as soon as they give an email.
 */
function WatchGuest({ onChange }: { onChange: (guest: boolean) => void }) {
  const guest = isGuest(useSaaSAuth().user);
  useEffect(() => onChange(guest), [guest, onChange]);
  return null;
}

/**
 * The agent server, for Connected agents' "Connect an agent" guide: the
 * address to paste into ChatGPT, Claude or another AI app, and our own help
 * guide (docs/help/ai-agents.md) as its "Learn more".
 */
const mcp = agentsOn
  ? {
      url: `${appUrl}/mcp`,
      name: site.name,
      docsUrl: `${appUrl}/help/ai-agents`,
    }
  : undefined;

/** POSTs JSON to one of the app's /api/auth routes. */
async function post(path: string, body: unknown) {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    sessionId?: string;
    message?: string;
  };
  if (!res.ok)
    throw new Error(data.message ?? `Sign-in failed (${res.status})`);
  return data;
}

/**
 * Buildbase in the browser: Buildbase's hosted sign-in page, with the session
 * in the httpOnly cookie levuche.com shares (the /api/auth routes keep it).
 * It also keeps an affiliate's ?ref= that levuche.com passed on, so a sale is
 * credited to the same affiliate. Renders without Buildbase until sign-in is
 * set up in the environment, and on the private pages of private-paths.ts.
 */
export function BuildbaseProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // The private preview link and a showcase's share link (#565) load no
  // tags, cookie banner or referral: src/lib/private-paths.ts.
  const quiet = isPrivatePath(usePathname());
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    if (quiet) return;
    const orgId = buildbaseEnvironmentId(buildbase);
    if (orgId) void captureReferral({ serverUrl: buildbase.serverUrl, orgId });
  }, [quiet]);

  if (!isAuthConfigured || quiet) return children;

  return (
    <SaaSOSProvider
      serverUrl={buildbase.serverUrl}
      version={ApiVersion.V1}
      orgId={buildbase.orgId}
      environment={buildbase.environment}
      ui={guest ? guestUi : ui}
      mcp={mcp}
      // Loads the tags attached to the app's sign-in client in the Buildbase
      // console (Settings > Tracking & tags): GA4, Google Ads, the Meta,
      // LinkedIn, X and TikTok pixels and the rest. Google tags start with
      // cookies off; every other tag waits for the visitor's yes in the
      // cookie banner. With nothing attached, nothing loads. Production has
      // its own sign-in client, so a tag attached there only loads on
      // app.levuche.com.
      tracking={{}}
      // Stripe's own set-up, payouts and refund screens inside Buildbase's
      // seller screens (Start selling and Settings > Selling, #187). The
      // `pure` entry loads Connect.js from Stripe only when a seller screen
      // asks for it, so no other screen fetches anything from Stripe. Its
      // hosts are in the CSP (src/lib/csp.ts, STRIPE_CONNECT).
      loadConnectAndInitialize={loadConnectAndInitialize}
      // The app shows its own state (the Sign in button turns off, then
      // reads "Signing in…"), so
      // Buildbase's full-screen "Redirecting..." cover stays off.
      fullScreenLoader={false}
      auth={{
        clientId: buildbase.clientId,
        redirectUrl: buildbase.redirectUrl,
        callbacks: {
          // Asked again when the ask fails: a page left half loaded must
          // not count as signed out (src/lib/read-session.ts).
          getSession: () => readSession(),
          handleAuthentication: async (code: string) => {
            const { sessionId } = await post('token', { code });
            if (!sessionId) throw new Error('Sign-in failed: no session');
            return { sessionId };
          },
          onSignOut: async () => {
            await post('signout', {});
          },
          // An invitation accepted, from the list or the email's link, lands
          // on the page's Home, which says once what the role allows (#435).
          // Here rather than in each screen: a refresh of Your pages would
          // otherwise send them to the page without that line. A rename, a
          // teammate or a role changed in Buildbase's screens: render the
          // server's pages again with the new names and roles. Switching
          // sites is the site switcher's (site-switcher.tsx).
          handleEvent: (event, data) => {
            if (event === 'workspace:invitation-accepted') {
              const { workspace } = data as { workspace: IWorkspace };
              router.push(`/sites/${workspace._id}?done=joined`);
            } else if (event !== 'workspace:changed') router.refresh();
          },
        },
      }}
    >
      <PrivacySignal />
      {children}
      <WatchGuest onChange={setGuest} />
      <ConsentBanner />
      <NewRelicUser />
    </SaaSOSProvider>
  );
}

/**
 * Asks visitors first whenever a tag attached in the console needs their
 * consent. It shows once and remembers the answer in the bb_consent cookie;
 * "Cookie settings" in the account menu opens it again. It asks only about
 * the kinds of tag really on the page. It's fixed to the bottom of the
 * screen, over everything, unless `fixed` is off and the page places it.
 */
export function ConsentBanner({ fixed = true }: { fixed?: boolean }) {
  const categories = useConsentCategories();
  if (categories.length === 0) return null;
  return (
    <CookieBanner
      fixed={fixed}
      privacyHref={`${site.websiteUrl}/privacy`}
      categories={categories}
    />
  );
}
