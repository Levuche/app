'use client';

import { useEffect } from 'react';
import {
  readScrollMessage,
  SCROLL_TO,
  SCROLLED,
  scrollShare,
  scrollTopFor,
} from '@/lib/page-view';

/**
 * Inside the Preview frame (src/app/view): says how far down the page is
 * when it's scrolled, and scrolls when the screen around it says to, so
 * Publish's before and after move together (src/lib/page-view.ts). It
 * listens only to the window that framed it (only the app may: the frame
 * sends frame-ancestors 'self'), and says nothing but a number. Opened on
 * its own, it does nothing.
 */
export function ScrollTogether() {
  useEffect(() => {
    if (window.parent === window) return;
    const page = document.scrollingElement ?? document.documentElement;
    // A scroll this frame was told to make isn't passed back on.
    let told = -1;
    const onScroll = () => {
      const share = scrollShare(
        page.scrollTop,
        page.scrollHeight,
        page.clientHeight
      );
      if (told >= 0 && Math.abs(share - told) < 0.01) return;
      told = -1;
      window.parent.postMessage({ type: SCROLLED, share }, '*');
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const share = readScrollMessage(event.data, SCROLL_TO);
      if (share === null) return;
      told = share;
      page.scrollTop = scrollTopFor(
        share,
        page.scrollHeight,
        page.clientHeight
      );
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('message', onMessage);
    };
  }, []);
  return null;
}
