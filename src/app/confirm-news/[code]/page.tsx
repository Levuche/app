import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { confirmLink } from '@/lib/selling/news-signups';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { databases } from '@/lib/sites';
import { confirmNow } from './actions';

const WORDS = BUYER_SELLING_WORDS.confirmNews.page;

type Props = { params: Promise<{ code: string }> };

export const metadata: Metadata = {
  title: WORDS.title,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * Where the link in a newsletter sign-up's email opens (#279). No account.
 * Opening it changes nothing, since mail apps open links to check them: the
 * button does. It never shows the address, and loads nothing that tracks
 * (PRIVATE_PATHS), as its address is that person's own.
 */
export default async function ConfirmNewsPage({ params }: Props) {
  const { code } = await params;
  const link = await confirmLink({ ...(await databases()) }, code);
  if (!link) return <Said title={WORDS.title} body={WORDS.unknown} />;
  if (link.state === 'old')
    return <Said title={WORDS.title} body={WORDS.old} />;
  if (link.state === 'done')
    return <Said title={WORDS.done(link.seller)} body={WORDS.doneBody} done />;
  return (
    <PageShell>
      <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold wrap-anywhere">
        {WORDS.ask(link.seller)}
      </h1>
      <p className="m-0">{WORDS.body}</p>
      <form action={confirmNow}>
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
  title,
  body,
  done = false,
}: {
  title: string;
  body: string;
  done?: boolean;
}) {
  return (
    <PageShell>
      <h1
        className="font-app-display text-app-display text-lv-text m-0 font-semibold wrap-anywhere"
        data-news-confirmed={done ? '' : undefined}
      >
        {title}
      </h1>
      <p className="m-0">{body}</p>
    </PageShell>
  );
}
