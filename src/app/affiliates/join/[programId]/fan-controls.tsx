'use client';

import { useSaaSAuth } from '@buildbase/sdk/react';
import { siteButtonClasses } from '@levuche/ui';
import { useState } from 'react';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

const JOIN = FAN_AFFILIATE_WORDS.join;
const JOINED = FAN_AFFILIATE_WORDS.joined;

/** Copies the fan's own link, and says so in words a screen reader hears. */
export function CopyLink({ link }: { link: string }) {
  const [said, setSaid] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={siteButtonClasses()}
        onClick={() =>
          navigator.clipboard.writeText(link).then(
            () => setSaid(JOINED.copied),
            () => setSaid(JOINED.byHand)
          )
        }
      >
        {JOINED.copy}
      </button>
      <span role="status" className="text-site-text-2 text-sm">
        {said}
      </span>
    </div>
  );
}

/** Who is signed in here, and a way to come back as someone else. */
export function OtherEmail({ email }: { email: string }) {
  const { signOut } = useSaaSAuth();
  const [busy, setBusy] = useState(false);
  return (
    <p
      data-join-as
      className="text-site-text-2 m-0 flex flex-wrap items-center gap-x-2 text-sm"
    >
      {email ? <span className="break-all">{JOIN.as(email)}</span> : null}
      <button
        type="button"
        disabled={busy}
        className="text-site-link min-h-control cursor-pointer border-0 bg-transparent p-0 font-semibold underline underline-offset-2"
        onClick={async () => {
          setBusy(true);
          // Loads the page again either way: it asks the server who's here.
          await Promise.resolve(signOut()).catch(() => undefined);
          window.location.assign(window.location.pathname);
        }}
      >
        {JOIN.other}
      </button>
    </p>
  );
}
