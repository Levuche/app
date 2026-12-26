import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { stopLinkSite } from '@/lib/selling/buyer-email-store';
import { TEST_CODE } from '@/lib/selling/buyer-emails';
import { signupSeller } from '@/lib/selling/news-signups';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingDb } from '@/lib/selling/db';
import { databases } from '@/lib/sites';
import { stopNow } from './actions';

const WORDS = BUYER_SELLING_WORDS.newsEmail.page;

type Props = { params: Promise<{ code: string }> };

export const metadata: Metadata = {
  title: BUYER_SELLING_WORDS.newsEmail.stop,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * Where the stop link in a creator's email to a buyer opens (#279). No
 * account, and it works whatever becomes of the page or the BUYER_EMAILS
 * switch. Opening it changes nothing, since mail apps open links to check
 * them: the button does. It never shows the buyer's address, and loads
 * nothing that tracks (PRIVATE_PATHS), as its address is the buyer's own.
 */
export default async function StopEmailsPage({ params }: Props) {
  const { code } = await params;
  if (code === TEST_CODE) return <Said body={WORDS.test} />;
  const env = await databases();
  const link = await stopLinkSite(sellingDb(env), code);
  if (!link) return <Said body={WORDS.unknown} />;
  const seller =
    (link.signupId && (await signupSeller(env.DB, link.signupId))) ||
    link.seller;
  if (link.stopped)
    return <Said title={WORDS.done(seller)} body={WORDS.doneBody} done />;
  return (
    <PageShell>
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold wrap-anywhere">
        {WORDS.ask(seller)}
      </h1>
      <p className="m-0">{WORDS.body}</p>
      <form action={stopNow}>
        <input type="hidden" name="code" value={code} />
        <PressOnce
          busy="Saving…"
          className={buttonClasses('primary', 'w-full sm:w-auto')}
        >
          {WORDS.button}
        </PressOnce>
      </form>
    </PageShell>
  );
}

function Said({
  title = BUYER_SELLING_WORDS.newsEmail.stop,
  body,
  done = false,
}: {
  title?: string;
  body: string;
  done?: boolean;
}) {
  return (
    <PageShell>
      <h1
        className="font-app-display text-app-display text-lv-text m-0 font-semibold wrap-anywhere"
        data-emails-stopped={done ? '' : undefined}
      >
        {title}
      </h1>
      <p className="m-0">{body}</p>
    </PageShell>
  );
}
