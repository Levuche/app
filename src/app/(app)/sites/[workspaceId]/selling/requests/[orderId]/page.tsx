import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StatusChip } from '@/components/app-ui/status';
import { LocalTime } from '@/components/local-time';
import { formatPrice } from '@/lib/billing';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { buttonClasses } from '@/lib/button';
import { requestOf } from '@/lib/selling/requests-view';
import { serviceOrderStore } from '@/lib/selling/service-orders';
import { isHeld } from '@/lib/selling/service-progress';
import { readWork } from '@/lib/selling/service-work';
import { requestTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { sellingDb } from '@/lib/selling/db';
import { databases, getSite } from '@/lib/sites';
import { SellingFrame, sellingScreen } from '../../screen';
import { RequestWork } from './request-work';

const WORDS = CREATOR_SELLING_WORDS.requests;
const DETAIL = WORDS.detail;

type Props = { params: Promise<{ workspaceId: string; orderId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  // Not the buyer or what they asked: a title shows in the browser's history.
  return {
    title: `${CREATOR_SELLING_WORDS.area.screens.requests.name}: ${site.name}`,
  };
}

/**
 * One request (#395): what the buyer asked for, who they are, when it's
 * due, and the work on it. For the owner and admins (`seeSales`); the work
 * needs `sell`, checked again by its route. The answers are the buyer's own
 * words, drawn as plain text with no link in them live.
 */
export default async function SellingRequest({ params }: Props) {
  const { workspaceId, orderId } = await params;
  const { access, start } = await sellingScreen(workspaceId, {
    needsSale: false,
  });
  const store = serviceOrderStore(sellingDb(await databases()));
  const order = await store.read(access.site.id, orderId);
  const read = order
    ? await readWork(
        {
          serverUrl: buildbase.serverUrl,
          sessionId: await currentSessionId(),
          workspaceId,
        },
        orderId
      )
    : ({ refused: 'gone' } as const);
  const row =
    order && 'sale' in read ? requestOf(read.sale.detail, order) : null;
  const back = (
    <Link
      href={`/sites/${workspaceId}/selling/requests`}
      className="text-lv-link self-start font-semibold underline-offset-4 hover:underline"
    >
      <span aria-hidden="true">← </span>
      {WORDS.back}
    </Link>
  );
  if (!order || !row || !('sale' in read))
    return (
      <SellingFrame tab="requests" workspaceId={workspaceId} start={start}>
        {back}
        <p role="alert" className="m-0" data-request-missing>
          {'refused' in read && read.refused === 'unavailable'
            ? WORDS.cantLoad
            : WORDS.gone}
        </p>
        {'refused' in read && read.refused === 'unavailable' ? (
          <a
            href={`/sites/${workspaceId}/selling/requests/${orderId}`}
            className={buttonClasses('outline', 'self-start')}
          >
            {WORDS.tryAgain}
          </a>
        ) : null}
      </SellingFrame>
    );

  const { sale } = read;
  const { detail } = sale;
  const answers = await store.answers(access.site.id, orderId);
  const money = (amount: number) =>
    formatPrice({ amount, currency: detail.currency });
  const facts: [string, ReactNode][] = [
    [DETAIL.buyer, detail.buyer.name ?? CREATOR_SELLING_WORDS.sales.noName],
    ...(detail.buyer.email
      ? ([
          [
            DETAIL.email,
            <a
              key="email"
              className="text-lv-link font-semibold underline-offset-4 hover:underline"
              href={`mailto:${detail.buyer.email}`}
            >
              {detail.buyer.email}
            </a>,
          ],
        ] as [string, ReactNode][])
      : []),
    ...(order.package
      ? ([[DETAIL.package, order.package]] as [string, ReactNode][])
      : []),
    [
      WORDS.columns.paid,
      detail.paid < detail.total
        ? WORDS.paidOf(money(detail.paid), money(detail.total))
        : money(detail.total),
    ],
    [
      DETAIL.paidOn,
      <LocalTime key="paid" iso={order.paidAt ?? sale.paidAt ?? detail.at} />,
    ],
    ...(row.dueAt
      ? ([[DETAIL.due, <LocalTime key="due" iso={row.dueAt} />]] as [
          string,
          ReactNode,
        ][])
      : []),
    ...(order.startedAt
      ? ([
          [DETAIL.started, <LocalTime key="started" iso={order.startedAt} />],
        ] as [string, ReactNode][])
      : []),
    ...(order.deliveredAt
      ? ([
          [
            DETAIL.delivered,
            <LocalTime key="delivered" iso={order.deliveredAt} />,
          ],
        ] as [string, ReactNode][])
      : []),
  ];
  const note = order.declineNote ?? order.deliveryNote ?? order.startNote;
  const head = 'text-app-body m-0 font-semibold';

  return (
    <SellingFrame tab="requests" workspaceId={workspaceId} start={start}>
      {back}
      <div
        data-request-detail={orderId}
        data-clarity-mask="true"
        className="grid min-w-0 items-start gap-x-10 gap-y-8 lg:grid-cols-2"
      >
        <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
          <h3 className="font-app-display text-app-title m-0 font-semibold [overflow-wrap:anywhere]">
            {row.title}
          </h3>
          <span data-request-group={row.group}>
            <StatusChip tone={requestTone(row.group)}>
              {WORDS.groups[row.group]}
            </StatusChip>
          </span>
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col gap-3" data-request-answers>
            <h4 className={head}>{DETAIL.answers}</h4>
            {answers.length ? (
              <>
                <dl className="m-0 flex flex-col gap-4">
                  {answers.map((one, at) => (
                    <div key={at} className="flex flex-col gap-1">
                      <dt className="text-lv-text-2">{one.question}</dt>
                      <dd className="m-0 [overflow-wrap:anywhere] whitespace-pre-line">
                        {one.answer}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-lv-text-2 text-app-small m-0">
                  {DETAIL.answersKept}
                </p>
              </>
            ) : (
              <p className="text-lv-text-2 m-0">{DETAIL.noAnswers}</p>
            )}
          </section>
          <dl className="m-0 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-semibold">{label}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
            {note ? (
              <div className="contents">
                <dt className="font-semibold">{DETAIL.yourNote}</dt>
                <dd className="m-0 [overflow-wrap:anywhere] whitespace-pre-line">
                  {note}
                </dd>
              </div>
            ) : null}
            {order.deliveryLink ? (
              <div className="contents">
                <dt className="font-semibold">{DETAIL.yourLink}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]">
                  {order.deliveryLink}
                </dd>
              </div>
            ) : null}
            {order.file ? (
              <div className="contents">
                <dt className="font-semibold">{DETAIL.yourFile}</dt>
                <dd className="m-0 [overflow-wrap:anywhere]" data-request-file>
                  {order.file.name}
                </dd>
              </div>
            ) : null}
          </dl>
          {detail.standing === 'disputed' ? (
            <p className="m-0">{DETAIL.disputed}</p>
          ) : null}
          {detail.standing === 'partly-refunded' ? (
            <p className="m-0">
              {DETAIL.partlyRefunded(money(detail.refunded))}
            </p>
          ) : null}
        </div>

        {!isHeld(detail.standing) ? null : access.allows('sell') ? (
          <RequestWork
            workspaceId={workspaceId}
            orderId={orderId}
            started={order.startedAt !== null}
            delivered={order.deliveredAt !== null}
            file={
              order.file
                ? { name: order.file.name, replaced: order.fileReplaced }
                : null
            }
            rest={
              sale.rest && {
                amount: money(sale.rest.amount),
                failed: sale.rest.failed,
              }
            }
            refundable={money(detail.refundable)}
          />
        ) : (
          <p className="text-lv-text-2 m-0">{DETAIL.notYours}</p>
        )}
      </div>
    </SellingFrame>
  );
}
