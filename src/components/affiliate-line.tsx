import Link from 'next/link';
import { CopyAddress } from '@/components/copy-address';
import type { MyAffiliate } from '@/lib/my-affiliate';

const quiet = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** "30" or "12.5", for "Earn 30%". */
const percentWords = (percent: number) =>
  String(Math.round(percent * 100) / 100);

/**
 * The person's own affiliate link, or one quiet line inviting them to
 * join, where they share their page: Home's Your link, the "Your page is
 * live" card after a first publish, and Settings > Links for your bios. It
 * is about the person, never the page, so it shows to anyone signed in, as
 * their own (docs/ROLES.md). Their link is the one their affiliate
 * dashboard shows (levuche.com/?ref=CODE), read on the server from
 * Buildbase (src/lib/my-affiliate.ts). Nothing at all when the program
 * isn't open here or Buildbase hasn't answered.
 */
export function AffiliateLine({
  affiliate,
}: {
  affiliate: MyAffiliate | null;
}) {
  if (!affiliate) return null;
  if (!affiliate.joined)
    return (
      <p className={quiet} data-affiliate-line="join">
        {affiliate.percent
          ? `Earn ${percentWords(affiliate.percent)}% when people you bring buy a page.`
          : 'Earn money when people you bring buy a page.'}{' '}
        <Link href="/affiliates" className={link}>
          Join the affiliate program
        </Link>
      </p>
    );
  const shown = affiliate.link.replace(/^https:\/\//, '');
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
      data-affiliate-line="joined"
    >
      <p className={`${quiet} min-w-0 break-all`}>
        <Link href="/affiliates" className={link}>
          Your affiliate link
        </Link>
        : <span data-affiliate-link>{shown}</span>
      </p>
      <CopyAddress
        address={shown}
        url={affiliate.link}
        compact
        label="Copy your affiliate link"
      />
    </div>
  );
}
