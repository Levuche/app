'use client';

import Link from 'next/link';
import { useSay } from '@/components/app-words';
import { PRICE_REMINDER_WORDS, PRIVACY_REMINDER_WORDS } from '@/lib/legal';

const SAY = PRIVACY_REMINDER_WORDS;
const SAY_PRICES = PRICE_REMINDER_WORDS;

const box =
  'bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg p-card m-0';
const link = 'font-semibold underline underline-offset-4';

/**
 * A reminder (#10), on the editor and the Publish screen, to add a
 * Privacy policy when the page sells or collects visitors' details
 * (draftPrivacyReminder in src/lib/publish.ts). It never stops a publish.
 */
export function PrivacyReminder({
  why,
  workspaceId,
}: {
  why: keyof typeof SAY | null;
  workspaceId: string;
}) {
  const say = useSay();
  if (!why) return null;
  return (
    <p role="note" data-privacy-reminder={why} className={box}>
      {say(SAY[why])}{' '}
      <Link href={`/sites/${workspaceId}/policies`} className={link}>
        {say('Add your Privacy policy')}
      </Link>
    </p>
  );
}

/**
 * A reminder (#664), on the Publish screen, to add a Refund policy and a
 * Legal notice when the page shows prices Levuche doesn't sell at
 * (draftPriceReminder in src/lib/publish.ts). It never stops a publish.
 */
export function PriceReminder({
  missing,
  workspaceId,
}: {
  missing: keyof typeof SAY_PRICES | null;
  workspaceId: string;
}) {
  const say = useSay();
  if (!missing) return null;
  return (
    <p role="note" data-price-reminder={missing} className={box}>
      {say(SAY_PRICES[missing])}{' '}
      <Link href={`/sites/${workspaceId}/policies`} className={link}>
        {say('Open your policies')}
      </Link>
    </p>
  );
}
