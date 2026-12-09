'use client';

import { openCookieBanner, useSaaSAuth } from '@buildbase/sdk/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId } from 'react';
import { UserIcon } from '@/components/app-icons';
import { useHelpPanel } from '@/components/help-panel';
import { agentsOn } from '@/lib/buildbase-config';
import { useConsentCategories } from '@/hooks/use-consent-categories';
import { buttonClasses } from '@/lib/button';
import { crispWebsiteId, endChat, openChat } from '@/lib/crisp';
import { STATUS_URL } from '@/lib/site';

const item = buttonClasses('quiet', 'w-full justify-start');

/** Crisp live chat, only when its website id is set (src/lib/crisp.ts). */
const chatId = crispWebsiteId(process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID);

/**
 * Who is signed in, Buildbase's own account and security screens, the AI
 * agents screen (/agents), the help
 * guides (in the help panel, or /help in a new tab), live chat with us
 * (Crisp, when it is set up), the service status page (STATUS_URL, in a new
 * tab), and signing out (of the app and levuche.com together). A native popover: it closes on
 * Escape or a tap outside, with no script of its own.
 */
export function AccountMenu({ name, email }: { name: string; email: string }) {
  const { openWorkspaceSettings, signOut, user } = useSaaSAuth();
  const router = useRouter();
  const id = useId();
  const help = useHelpPanel();
  // Only while a tag attached in the console needs consent.
  const hasCookieChoices = useConsentCategories().length > 0;
  // Every item closes the menu as it acts.
  const closes = { popoverTarget: id, popoverTargetAction: 'hide' } as const;

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        className={buttonClasses('outline', 'max-w-[60vw] max-sm:px-3')}
      >
        {/* On a phone the bar has no room for a name beside the page
            switcher (#516): a person mark, with the name for screen readers. */}
        <UserIcon className="sm:hidden" />
        <span className="truncate max-sm:sr-only" data-clarity-mask="true">
          {name || email}
        </span>
      </button>
      <div
        id={id}
        popover="auto"
        className="bg-lv-card text-lv-text border-lv-border right-gutter rounded-card inset-auto top-14 m-0 w-64 max-w-[calc(100vw-2rem)] border p-2 shadow-lg"
      >
        <p
          className="text-lv-text-2 text-small m-0 truncate px-3 pt-1 pb-2"
          data-clarity-mask="true"
        >
          {email}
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
        {agentsOn && (
          <Link
            href="/agents"
            className={item}
            onClick={() => document.getElementById(id)?.hidePopover()}
          >
            AI agents
          </Link>
        )}
        <Link
          href="/new"
          className={item}
          onClick={() => document.getElementById(id)?.hidePopover()}
        >
          Make another page
        </Link>
        <Link
          href="/help"
          aria-haspopup={help ? 'dialog' : undefined}
          className={item}
          onClick={(event) => {
            document.getElementById(id)?.hidePopover();
            // The guides open in the help panel, over this screen; a new
            // tab still gets the Help page.
            if (
              !help ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            help.openHelp(
              undefined,
              document.querySelector<HTMLElement>(`[popovertarget="${id}"]`)
            );
          }}
        >
          Help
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
      </div>
    </>
  );
}
