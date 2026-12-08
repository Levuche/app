import type { Metadata } from 'next';
import Link from 'next/link';
import { BuyButton } from '@/components/buy-button';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { Allowed, ReadOnlyNotice } from '@/components/role-notice';
import { SiteTabs } from '@/components/site-tabs';
import {
  formatPrice,
  priceValue,
  priceWords,
  whyNoCheckout,
} from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import {
  CNAME_TARGET,
  daysUntil,
  dayWords,
  domainPaid,
  domainState,
  looksBare,
  REMIND_DAYS,
  statusWords,
  verifyName,
  verifyValue,
} from '@/lib/domains';
import { siteAddress } from '@/lib/handle';
import {
  domainOffer,
  domainsAreOpen,
  loadDomain,
  paidUntilOf,
} from '@/lib/site-domain';
import { database, getSite, listAddOns } from '@/lib/sites';
import { buyAddOn } from '../buy-actions';
import { CheckDomain, ConnectDomain, RemoveDomain } from './domain-forms';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ done?: string | string[]; why?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Own domain for ${site.name}` };
}

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** What the page says after coming back from the checkout. */
function boughtWords(done: string | undefined, why: string | undefined) {
  switch (done) {
    case 'paid':
      return 'Thanks! Your domain year is paid. It can take a moment to show here; reload if it doesn’t.';
    case 'not-paid':
      return 'Nothing was paid. You can buy a domain year whenever you’re ready.';
    case 'not-allowed':
      return 'Only the owner and admins can buy for this page.';
    case 'page-not-bought':
      return 'Buy your page first: an own domain is for pages that can go live.';
    case 'not-for-sale':
      return 'Own domains aren’t on sale right now.';
    case 'not-bought':
      return whyNoCheckout(why);
    case 'removed':
      return 'Domain removed. Your page is at its levuche.page address again.';
    default:
      return '';
  }
}

/** One check's line: what it is and where it stands. */
function Check({
  name,
  done,
  words,
}: {
  name: string;
  done: boolean;
  words: string;
}) {
  return (
    <li
      data-domain-check={name}
      data-done={done ? '' : undefined}
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <span className="font-semibold">{name}</span>
      <span
        className={
          done
            ? 'text-lv-success font-semibold'
            : 'text-lv-text-2 font-semibold'
        }
      >
        {done ? 'Done' : words}
      </span>
    </li>
  );
}

/**
 * A page's own domain (#31, #590, #591), on its own screen under Settings:
 * buy a year, add the domain, set its two DNS records and follow the checks,
 * then see when the year ends and renew. Everyone on the team sees where it
 * stands; only the owner and admins can buy (`buy`) or connect, check and
 * remove (`manage`).
 */
export default async function DomainPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const access = await getSite(workspaceId);
  const { site, paid, allows, ownerName } = access;
  const db = await database();
  const offers = await listAddOns(workspaceId);
  const row = await loadDomain(db, site.id, offers);
  const offer = domainOffer(offers);
  const until = row?.paidUntil ?? paidUntilOf(offers) ?? null;
  const yearPaid = until !== null && domainPaid({ paidUntil: until });
  const price = offer ? priceWords(offer) : null;
  const handleAddress = siteAddress(site.handle);
  const open = domainsAreOpen();
  const said = boughtWords(first(query.done), first(query.why));
  const state = row ? domainState(row) : null;
  const canManage = allows('manage');
  const days = until ? daysUntil(until) : null;
  const soon = days !== null && days > 0 && days <= REMIND_DAYS[0];

  const buyForm = (label: string) =>
    offer?.purchasable && offer.price ? (
      <Allowed access={access} action="buy">
        <form action={buyAddOn.bind(null, 'domain')}>
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <BuyButton
            className={buttonClasses('primary', 'self-start')}
            value={priceValue(offer.price)}
            currency={offer.price.currency}
          >
            {label}
          </BuyButton>
        </form>
      </Allowed>
    ) : null;

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="settings" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex max-w-2xl flex-col gap-2">
          <Link
            href={`/sites/${workspaceId}/settings`}
            className="text-small self-start font-semibold underline"
          >
            Back to Settings
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h1 className="text-title m-0">Your own domain</h1>
            <GuideLink guide="own-domain" />
          </div>
        </div>
        <p role="status" className="m-0 max-w-2xl font-semibold empty:hidden">
          {said}
        </p>
        {!canManage ? <ReadOnlyNotice ownerName={ownerName} /> : null}

        <section
          data-domain-state={state ?? (yearPaid ? 'no-domain' : 'not-bought')}
          className="bg-lv-card border-lv-border rounded-card flex max-w-2xl flex-col gap-4 border-2 p-5"
        >
          {!row ? (
            <>
              <p className="m-0">
                Show your page at a domain you own, such as www.yourname.com,
                instead of {handleAddress}. Your levuche.page link keeps working
                and sends visitors to your domain.
              </p>
              {!open ? (
                <p className="m-0 font-semibold">
                  Own domains aren’t open on this address yet.
                </p>
              ) : !paid ? (
                <p className="m-0">
                  An own domain is for pages that can go live.{' '}
                  <Link
                    href={`/sites/${workspaceId}/publish`}
                    className="font-semibold underline"
                  >
                    Buy your page first
                  </Link>
                  .
                </p>
              ) : !yearPaid ? (
                <>
                  <p className="m-0">
                    {price
                      ? `An own domain costs ${price}, paid once a year for this page.`
                      : 'Own domains aren’t on sale right now.'}{' '}
                    We set up HTTPS for you. You need a domain from any
                    registrar, such as Namecheap, GoDaddy or Cloudflare.
                  </p>
                  {buyForm(
                    offer?.price
                      ? `Buy a domain year for ${formatPrice(offer.price)}`
                      : 'Buy a domain year'
                  )}
                </>
              ) : (
                <>
                  <p className="m-0">
                    Your domain year is paid until {dayWords(until!)}. Type the
                    domain to use. A subdomain such as www.yourname.com or
                    links.yourname.com works with every registrar.
                  </p>
                  <Allowed access={access} action="manage">
                    <ConnectDomain workspaceId={workspaceId} />
                  </Allowed>
                </>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <h2 className="text-body m-0 font-bold break-all">
                  {row.hostname}
                </h2>
                <p className="text-lv-text-2 m-0">
                  {state === 'live'
                    ? `Live. Visitors to ${handleAddress} are sent here.`
                    : state === 'lapsed'
                      ? `The domain year ended, so ${row.hostname} sends visitors to ${handleAddress}. Renew to show your page here again.`
                      : 'Setting up. Your page stays at its levuche.page address until this is done.'}
                </p>
              </div>

              {state === 'checking' || state === 'pointing' ? (
                <>
                  <p className="m-0">
                    Add these two records where your domain’s DNS is managed
                    (often your registrar), then choose Check again.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="text-small w-full border-collapse text-left">
                      <thead>
                        <tr className="border-lv-border border-b-2">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Name</th>
                          <th className="py-2">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          data-record="txt"
                          className="border-lv-border border-b"
                        >
                          <td className="py-2 pr-3 font-semibold">TXT</td>
                          <td className="py-2 pr-3 break-all">
                            {verifyName(row.hostname)}
                          </td>
                          <td className="py-2">
                            <span className="flex items-center gap-2 break-all">
                              {verifyValue(row.verifyCode)}
                              <CopyAddress
                                compact
                                address={verifyValue(row.verifyCode)}
                                url={verifyValue(row.verifyCode)}
                              />
                            </span>
                          </td>
                        </tr>
                        <tr data-record="cname">
                          <td className="py-2 pr-3 font-semibold">CNAME</td>
                          <td className="py-2 pr-3 break-all">
                            {row.hostname}
                          </td>
                          <td className="py-2">
                            <span className="flex items-center gap-2 break-all">
                              {CNAME_TARGET}
                              <CopyAddress
                                compact
                                address={CNAME_TARGET}
                                url={CNAME_TARGET}
                              />
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  {looksBare(row.hostname) ? (
                    <p className="text-small m-0">
                      Most registrars can’t put a CNAME on a bare domain like{' '}
                      {row.hostname}. If yours can’t, remove this one, add www.
                      {row.hostname} instead, and forward {row.hostname} to it
                      at your registrar.
                    </p>
                  ) : null}
                </>
              ) : null}

              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                <Check
                  name="You own the domain (TXT)"
                  done={Boolean(row.verifiedAt)}
                  words="Waiting for the TXT record"
                />
                <Check
                  name="It points to Levuche (CNAME)"
                  done={row.hostnameStatus === 'active'}
                  words={
                    row.verifiedAt
                      ? statusWords(row.hostnameStatus)
                      : 'After the TXT record'
                  }
                />
                <Check
                  name="HTTPS"
                  done={row.sslStatus === 'active'}
                  words={
                    row.verifiedAt
                      ? statusWords(row.sslStatus)
                      : 'After the TXT record'
                  }
                />
              </ul>
              {row.problem && state === 'pointing' ? (
                <p className="text-small m-0">Cloudflare says: {row.problem}</p>
              ) : null}

              {state === 'live' ? (
                <CopyAddress address={row.hostname} share="outline" />
              ) : null}

              <Allowed access={access} action="manage">
                <div className="flex flex-wrap gap-3">
                  {state === 'checking' || state === 'pointing' ? (
                    <CheckDomain workspaceId={workspaceId} />
                  ) : null}
                  <RemoveDomain
                    workspaceId={workspaceId}
                    hostname={row.hostname}
                  />
                </div>
              </Allowed>
            </>
          )}
        </section>

        {row || yearPaid ? (
          <section
            data-domain-year
            className="bg-lv-card border-lv-border rounded-card flex max-w-2xl flex-col gap-3 border-2 p-5"
          >
            <h2 className="text-body m-0 font-bold">Your domain year</h2>
            <p className="m-0">
              {until
                ? days !== null && days > 0
                  ? `Paid until ${dayWords(until)}${soon ? `, in ${days} ${days === 1 ? 'day' : 'days'}` : ''}.`
                  : `Ended on ${dayWords(until)}.`
                : 'Not paid.'}{' '}
              {price
                ? `Renewing costs ${price}; a new year starts when this one ends.`
                : ''}
            </p>
            <p className="text-lv-text-2 text-small m-0">
              If it isn’t renewed, your domain stays connected and sends
              visitors to {handleAddress}. Renew any time to show your page
              there again.
            </p>
            {buyForm(
              days !== null && days > 0
                ? 'Renew for a year'
                : 'Buy a domain year'
            )}
          </section>
        ) : null}
      </main>
    </>
  );
}
