import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Banner } from '@/components/app-ui/banner';
import { ButtonLink } from '@/components/app-ui/button';
import { EmptyState } from '@/components/app-ui/empty-state';
import { StatusChip } from '@/components/app-ui/status';
import { LocalTime } from '@/components/local-time';
import type { ChipTone } from '@/lib/app-ui';
import {
  type BuyerEmailRow,
  type BuyerEmailStatus,
  buyerEmailStore,
} from '@/lib/selling/buyer-email-store';
import { chosenPeople, SIGNUPS } from '@/lib/selling/buyer-emails';
import { buyerEmailsOn } from '@/lib/selling/buyer-news';
import { ORDERS_READ_MAX } from '@/lib/selling/orders-view';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingDb } from '@/lib/selling/db';
import { databases, getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { emailContact, newsAudience } from './load';
import { StopEmail } from './stop-email';
import { WriteEmail } from './write-email';

const AREA = CREATOR_SELLING_WORDS.area;
const WORDS = CREATOR_SELLING_WORDS.buyerEmails;
const heading =
  'font-app-display text-app-heading text-lv-text m-0 font-semibold';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.emails.name}: ${site.name}` };
}

/**
 * Selling > Emails (#279): the owner and admins write to buyers who said
 * yes to news on the buy page and to confirmed sign-ups, and see how far each email got. Only counts
 * show here, never who: Orders has the buyers. Not found until the deploy
 * turns it on (BUYER_EMAILS). The emails themselves go from the sites
 * Worker's job (src/lib/selling/buyer-email-run.ts).
 */
export default async function SellingEmails({ params }: Props) {
  const { workspaceId } = await params;
  if (!buyerEmailsOn(process.env)) notFound();
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="emails" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="emails" start={start} />
      </SellingFrame>
    );
  const [audience, contact, emails] = await Promise.all([
    newsAudience(access),
    emailContact(access),
    buyerEmailStore(sellingDb(await databases()), access.site.id).list(),
  ]);
  const live = access.site.status === 'live';

  return (
    <SellingFrame
      tab="emails"
      workspaceId={workspaceId}
      start={start}
      wide={false}
    >
      {!audience ? (
        <p role="alert" className="m-0" data-emails-cant-load>
          {WORDS.cantLoad}
        </p>
      ) : audience.buyers.length + audience.signups.length === 0 ? (
        <div
          className="border-lv-line rounded-app-lg border"
          data-emails-nobody
        >
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={WORDS.nobody.title}
          >
            {WORDS.nobody.body}
          </EmptyState>
        </div>
      ) : !contact ? (
        <Banner
          tone="warn"
          title={WORDS.address.title}
          action={
            <ButtonLink href={sellingTabPath(workspaceId, 'details')}>
              {WORDS.address.button}
            </ButtonLink>
          }
        >
          {WORDS.address.body}
        </Banner>
      ) : (
        <section
          aria-labelledby="write-email-title"
          className="flex flex-col gap-3"
        >
          <h3 id="write-email-title" className={heading}>
            {WORDS.write}
          </h3>
          {live ? null : <Banner tone="warn" title={WORDS.needsLive} />}
          <WriteEmail
            workspaceId={workspaceId}
            live={live}
            audiences={[
              {
                itemId: '',
                label: WORDS.everyone(chosenPeople(audience, '').length),
                people: chosenPeople(audience, '').length,
              },
              ...(audience.signups.length
                ? [
                    {
                      itemId: SIGNUPS,
                      label: WORDS.signups(
                        chosenPeople(audience, SIGNUPS).length
                      ),
                      people: chosenPeople(audience, SIGNUPS).length,
                    },
                  ]
                : []),
              ...audience.products.map(({ id, title }) => ({
                itemId: id,
                label: WORDS.product(title, chosenPeople(audience, id).length),
                people: chosenPeople(audience, id).length,
              })),
            ]}
            note={audience.more ? WORDS.olderOrders(ORDERS_READ_MAX) : null}
          />
        </section>
      )}
      <section
        aria-labelledby="your-emails-title"
        className="flex flex-col gap-3"
        data-emails-list
      >
        <h3 id="your-emails-title" className={heading}>
          {WORDS.sentTitle}
        </h3>
        {emails.length ? (
          <>
            <ul className="border-lv-line divide-lv-line rounded-app-lg m-0 list-none divide-y border p-0">
              {emails.map((email) => (
                <EmailRow
                  key={email.id}
                  workspaceId={workspaceId}
                  email={email}
                />
              ))}
            </ul>
            <p className="text-app-small text-lv-text-3 m-0">
              {WORDS.progressNote}
            </p>
          </>
        ) : (
          <p className="text-lv-text-2 m-0">{WORDS.none}</p>
        )}
      </section>
    </SellingFrame>
  );
}

const TONES: Record<BuyerEmailStatus, ChipTone> = {
  queued: 'info',
  sending: 'info',
  sent: 'ok',
  cancelled: 'plain',
  stopped: 'plain',
};

function EmailRow({
  workspaceId,
  email,
}: {
  workspaceId: string;
  email: BuyerEmailRow;
}) {
  const open = email.status === 'queued' || email.status === 'sending';
  return (
    <li
      className="flex flex-col gap-2 p-4"
      data-buyer-email={email.id}
      data-status={email.status}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 font-semibold wrap-anywhere">
          {email.subject}
        </span>
        <StatusChip tone={TONES[email.status]}>
          {WORDS.status[email.status]}
        </StatusChip>
      </div>
      <div className="text-lv-text-2 text-app-small flex flex-wrap items-center gap-x-3 gap-y-1">
        <LocalTime iso={email.createdAt} />
        <span>{WORDS.progress(email.sent, email.people)}</span>
      </div>
      <details>
        <summary className="text-app-small text-lv-link cursor-pointer font-semibold">
          {WORDS.showBody}
        </summary>
        <p className="m-0 mt-2 wrap-anywhere whitespace-pre-wrap">
          {email.body}
        </p>
      </details>
      {open ? (
        <StopEmail
          workspaceId={workspaceId}
          emailId={email.id}
          started={email.status === 'sending'}
        />
      ) : null}
    </li>
  );
}
