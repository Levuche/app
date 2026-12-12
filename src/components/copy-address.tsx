'use client';

import { useEffect, useRef, useState } from 'react';
import { CopyIcon, ShareIcon } from '@/components/app-icons';
import { IconButton } from '@/components/icon-button';
import { type ButtonLook, buttonClasses } from '@/lib/button';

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
  label = 'Copy link',
  share,
  look = 'outline',
}: {
  address: string;
  /** What's copied, when it isn't the address on https. */
  url?: string;
  /** Just the copy icon, with `label` in its tooltip. */
  compact?: boolean;
  /**
   * What the copy button says: "Copy link" for an address, or as "Copy
   * value" for a DNS record's value, which isn't a link.
   */
  label?: string;
  /**
   * Also a Share button, in this look: the phone's own share sheet where
   * there is one, so the link goes straight into a post or a message, and a
   * copy where there isn't.
   */
  share?: ButtonLook;
  /** The copy button's look, outline unless the place calls for quieter. */
  look?: ButtonLook;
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
      say(
        label === 'Copy link'
          ? 'Select the address to copy it.'
          : 'Select the text to copy it.'
      );
    }
  };

  const shareIt = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url });
      } catch {
        // Closed without sharing: nothing to say.
      }
      return;
    }
    await copy();
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      {share ? (
        <button
          type="button"
          className={buttonClasses(share)}
          onClick={shareIt}
          data-share
        >
          <ShareIcon />
          Share
        </button>
      ) : null}
      {compact ? (
        <IconButton
          label={label}
          look="outline"
          icon={<CopyIcon />}
          onClick={copy}
        />
      ) : (
        <button type="button" className={buttonClasses(look)} onClick={copy}>
          <CopyIcon />
          {label}
        </button>
      )}
      <span role="status" className="text-lv-text-2 text-app-small">
        {said}
      </span>
    </span>
  );
}
