'use client';

import { useEffect, useRef, useState } from 'react';
import { CopyIcon } from '@/components/app-icons';
import { IconButton } from '@/components/icon-button';
import { buttonClasses } from '@/lib/button';

/** How long "Copied." stays, long enough for a screen reader to say it. */
const SHOWN_FOR = 4000;

/**
 * Copies a site's address, and says so for a moment in words a screen
 * reader hears too. Without the clipboard (an old browser, a page not
 * served over https), it says how to copy it by hand instead. Pressed
 * again while it still says so, it says it again, so it's heard again.
 */
export function CopyAddress({
  address,
  url = `https://${address}`,
  compact = false,
}: {
  address: string;
  /** What's copied, when it isn't the address on https. */
  url?: string;
  /** Just the copy icon, with "Copy link" in its tooltip. */
  compact?: boolean;
}) {
  const [said, setSaid] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Leaving the page cancels a pending "Copied." or its clearing.
  useEffect(() => {
    const pending = timer;
    return () => clearTimeout(pending.current);
  }, []);

  const say = (words: string) => {
    clearTimeout(timer.current);
    // Empty the status line first: a screen reader only speaks a change.
    setSaid('');
    timer.current = setTimeout(() => {
      setSaid(words);
      timer.current = setTimeout(() => setSaid(''), SHOWN_FOR);
    }, 50);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      say('Copied.');
    } catch {
      say('Select the address to copy it.');
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      {compact ? (
        <IconButton
          label="Copy link"
          look="outline"
          icon={<CopyIcon />}
          onClick={copy}
        />
      ) : (
        <button
          type="button"
          className={buttonClasses('outline')}
          onClick={copy}
        >
          <CopyIcon />
          Copy link
        </button>
      )}
      <span role="status" className="text-lv-text-2 text-small">
        {said}
      </span>
    </span>
  );
}
