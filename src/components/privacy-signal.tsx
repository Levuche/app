'use client';

import {
  getAnalyticsConsent,
  setAnalyticsConsent,
} from '@buildbase/sdk/tracking';
import { useEffect } from 'react';
import { answerFromSignal, type WithSignal } from '@/lib/privacy-signal';

/**
 * Answers the cookie question with a no for a browser that sends Global
 * Privacy Control (lib/privacy-signal.ts). Goes inside whatever loads the
 * tags, so its effect runs before that one's: the answer is there before any
 * tag is. It is kept in the bb_consent cookie, which levuche.com reads too.
 */
export function PrivacySignal() {
  useEffect(() => {
    const answer = answerFromSignal(
      navigator as WithSignal,
      getAnalyticsConsent()
    );
    if (answer) setAnalyticsConsent(answer, { source: 'browser_signal' });
  }, []);
  return null;
}
