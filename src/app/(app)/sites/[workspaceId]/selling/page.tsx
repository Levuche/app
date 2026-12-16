import type { Metadata } from 'next';
import Link from 'next/link';
import { sellingPaths } from '@/lib/selling/gates';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { CantCheck, SellingFrame, sellingScreen } from './screen';
import { SellerFigures } from './seller-screens';

const AREA = CREATOR_SELLING_WORDS.area;
const STEPS = CREATOR_SELLING_WORDS.startSelling.steps;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.overview.name}: ${site.name}` };
}

/**
 * Selling > Overview (#1065): the seller's figures, and what's left of
 * Start selling while anything is. A page that can't sell yet opens
 * Start selling instead, so the old /selling links still land there.
 */
export default async function SellingOverview({ params }: Props) {
  const { workspaceId } = await params;
  const { start } = await sellingScreen(workspaceId);
  const left = (start?.steps ?? []).filter((one) => !one.done);
  return (
    <SellingFrame tab="overview">
      {!start ? <CantCheck /> : null}
      {left.length ? (
        <section
          data-selling-left
          className="bg-lv-surface-2 rounded-app-md flex flex-col gap-2 px-4 py-3"
        >
          <h3 className="text-app-body-strong m-0 font-semibold">
            {AREA.left}
          </h3>
          <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0">
            {left.map(({ step }) => (
              <li key={step}>
                <Link
                  href={sellingPaths(workspaceId).startSelling}
                  className="text-lv-link font-semibold underline-offset-4 hover:underline"
                >
                  {STEPS[step].title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <SellerFigures workspaceId={workspaceId} />
    </SellingFrame>
  );
}
