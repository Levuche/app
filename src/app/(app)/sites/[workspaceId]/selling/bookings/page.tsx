import type { Metadata } from 'next';
import { Card } from '@/components/app-ui/card';
import { CopyAddress } from '@/components/copy-address';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { appUrl } from '@/lib/site';
import { bookingFeedStore, feedAddress } from '@/lib/selling/booking-feed';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, getSite } from '@/lib/sites';
import { setBookingFeed } from '../actions';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { SellerCalls } from '../seller-screens';
import { CallSetupCards } from './call-setup';

const AREA = CREATOR_SELLING_WORDS.area;
const FEED = CREATOR_SELLING_WORDS.bookings.feed;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.bookings.name}: ${site.name}` };
}

/**
 * Selling > Bookings (#372): Buildbase's own list of the calls booked on
 * this page, to cancel with a full refund, move or mark who came, then the
 * creator's calendar and meeting links (#265, `CallSetupCards`), then a
 * private address that puts them in the creator's own calendar app. The
 * owner and admins see it (`seeSales`); changing a booking or the address
 * needs `sell`, and Buildbase checks each change again.
 */
export default async function SellingBookings({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="bookings" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="bookings" start={start} />
      </SellingFrame>
    );
  const canManage = access.allows('sell');
  const feed = canManage
    ? await bookingFeedStore(await database(), workspaceId).current(
        access.site.id
      )
    : null;
  const address = feed ? feedAddress(appUrl, feed.code) : null;
  return (
    <SellingFrame tab="bookings" workspaceId={workspaceId} start={start}>
      <SellerCalls workspaceId={workspaceId} canManage={canManage} />
      {canManage ? <CallSetupCards workspaceId={workspaceId} /> : null}
      {canManage ? (
        <Card
          data-booking-feed={address ? 'on' : 'off'}
          className="flex flex-col gap-3"
        >
          <h3 className="text-app-heading text-lv-text m-0 font-semibold">
            {FEED.title}
          </h3>
          <p className="text-lv-text-2 m-0">{FEED.lead}</p>
          {address ? (
            <>
              <p className="m-0">
                <code
                  data-booking-feed-address
                  className="bg-lv-surface-2 rounded-app-md block px-3 py-2 text-sm break-all select-all"
                >
                  {address}
                </code>
              </p>
              <p className="text-lv-text-2 m-0">{FEED.keepPrivate}</p>
            </>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {address ? <CopyAddress address={address} url={address} /> : null}
            <form action={setBookingFeed}>
              <input type="hidden" name="workspaceId" value={workspaceId} />
              <PressOnce
                name="do"
                value="new"
                busy="Making it…"
                className={buttonClasses('outline')}
              >
                {address ? FEED.again : FEED.make}
              </PressOnce>
            </form>
            {address ? (
              <form action={setBookingFeed}>
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <PressOnce
                  name="do"
                  value="end"
                  busy="Turning it off…"
                  className={buttonClasses('ghost')}
                >
                  {FEED.end}
                </PressOnce>
              </form>
            ) : null}
          </div>
        </Card>
      ) : null}
    </SellingFrame>
  );
}
