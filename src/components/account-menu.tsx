'use client';

import { openCookieBanner, useSaaSAuth } from '@buildbase/sdk/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId } from 'react';
import { Tip } from '@/components/app-ui/tooltip';
import { initials } from '@/components/site-switcher';
import { useConsentCategories } from '@/hooks/use-consent-categories';
import { buttonClasses } from '@/lib/button';
import { GUEST_NAME, GUEST_WORDS } from '@/lib/guest';
import { crispWebsiteId, endChat, openChat } from '@/lib/crisp';
import { STATUS_URL, websiteUrl } from '@/lib/site';
import { cn } from '@levuche/kit';

const item = buttonClasses('quiet', 'w-full justify-start');

/**
 * Levuche's own terms and privacy policy (#699), on this environment's
 * website, as every creator page's footer links them.
 */
const LEGAL = [
  { label: 'Terms', href: `${websiteUrl}/terms` },
  { label: 'Privacy', href: `${websiteUrl}/privacy` },
] as const;

/** Crisp live chat, only when its website id is set (src/lib/crisp.ts). */
const chatId = crispWebsiteId(process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID);

/**
 * Who is signed in, at the foot of the side menu (app#839), or under More
 * on a phone: Buildbase's own account and security screens, making another
 * page, live chat with us (Crisp, when it is set up), the service status
 * page (STATUS_URL, in a new tab), and signing out (of the app and
 * levuche.com together). Under them, one row of small links to Levuche's
 * Terms and Privacy policy (#699), in a new tab so work isn't lost. A guest (#1109) has no Sign out, because signing
 * out would lose their page for good: Save my page (the email step) takes
 * its place. AI agents and Help are places in the menu itself.
 * A native popover: it closes on Escape or a tap outside, with no script of
 * its own. `placement` puts it beside the side menu's foot ("side") or
 * above the phone's tab bar ("sheet").
 */
export function AccountMenu({
  name,
  email,
  guest,
  saveHref,
  placement,
}: {
  name: string;
  email: string;
  guest: boolean;
  saveHref: string | null;
  placement: 'side' | 'sheet';
}) {
  const { openWorkspaceSettings, signOut, user } = useSaaSAuth();
  const router = useRouter();
  const id = useId();
  // Only while a tag attached in the console needs consent.
  const hasCookieChoices = useConsentCategories().length > 0;
  // Every item closes the menu as it acts.
  const closes = { popoverTarget: id, popoverTargetAction: 'hide' } as const;
  const shown = guest ? GUEST_NAME : name || email;

  return (
    <>
      <Tip label="Your account" side="right" whenWordsHidden>
        <button
          type="button"
          popoverTarget={id}
          data-account-menu
          className="font-app text-app-label text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text focus-visible:outline-lv-focus h-app-control rounded-app-sm rail:mx-auto rail:size-app-control-lg rail:justify-center rail:px-0 rail:focus-visible:outline-offset-0 flex w-full min-w-0 items-center gap-2.5 px-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden
            className="bg-lv-brand-soft text-lv-on-brand-soft text-app-small flex size-6 shrink-0 items-center justify-center rounded-full font-semibold"
          >
            {initials(shown)}
          </span>
          <span
            className="min-w-0 truncate"
            data-rail-hide
            data-clarity-mask="true"
          >
            {shown}
          </span>
        </button>
      </Tip>
      <div
        id={id}
        popover="auto"
        className={cn(
          'bg-lv-surface text-lv-text border-lv-line rounded-app-lg shadow-app-lg m-0 w-64 max-w-[calc(100vw-1rem)] border p-2',
          placement === 'side'
            ? 'inset-auto bottom-2 left-2'
            : 'inset-x-2 top-auto bottom-[calc(var(--shell-tabbar-h)+0.5rem)] w-auto'
        )}
      >
        <p
          className="text-lv-text-2 text-app-small m-0 truncate px-3 pt-1 pb-2"
          data-clarity-mask="true"
        >
          {guest ? GUEST_WORDS.banner.title : email}
        </p>
        <button
          type="button"
          {...closes}
          className={item}
          onClick={() => openWorkspaceSettings('profile')}
        >
          Account
        </button>
        <button
          type="button"
          {...closes}
          className={item}
          onClick={() => openWorkspaceSettings('security')}
        >
          Security and devices
        </button>
        <Link
          href="/new"
          className={item}
          onClick={() => document.getElementById(id)?.hidePopover()}
        >
          Make another page
        </Link>
        {chatId && (
          <button
            type="button"
            {...closes}
            className={item}
            onClick={() => openChat(chatId, user?.id ?? null)}
          >
            Chat with us
          </button>
        )}
        <a
          href={STATUS_URL}
          target="_blank"
          rel="noopener"
          className={item}
          onClick={() => document.getElementById(id)?.hidePopover()}
        >
          Service status
        </a>
        {hasCookieChoices && (
          <button
            type="button"
            {...closes}
            className={item}
            onClick={() => openCookieBanner()}
          >
            Cookie settings
          </button>
        )}
        {guest ? (
          saveHref ? (
            <Link
              href={saveHref}
              data-guest-save-menu
              className={item}
              onClick={() => document.getElementById(id)?.hidePopover()}
            >
              {GUEST_WORDS.save}
            </Link>
          ) : null
        ) : (
          <button
            type="button"
            {...closes}
            className={item}
            onClick={async () => {
              endChat();
              await signOut();
              router.refresh();
            }}
          >
            Sign out
          </button>
        )}
        <p
          className="border-lv-line m-0 mt-2 flex gap-1 border-t pt-2"
          data-account-legal
        >
          {LEGAL.map(({ label, href }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener"
              className={buttonClasses(
                'quiet',
                'text-app-small flex-1 justify-center'
              )}
              onClick={() => document.getElementById(id)?.hidePopover()}
            >
              {label}
            </a>
          ))}
        </p>
      </div>
    </>
  );
}
