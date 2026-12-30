import type { Metadata } from 'next';
import Link from 'next/link';
import { LockIcon } from '@/components/app-icons';
import { BuyButton } from '@/components/buy-button';
import { CancelLine } from '@/components/cancel-line';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { Allowed, ReadOnlyNotice } from '@/components/role-notice';
import {
  formatPrice,
  NOT_SOLD_HERE,
  NOT_SOLD_HERE_WORDS,
  PRICE_CHANGED,
  PRICE_CHANGED_WORDS,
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
import { tellTeamLater } from '@/lib/tell-team';
import { CheckoutReturn } from '@/components/checkout-return';
import { BuyForm } from '../buy-form';
import { CheckDomain, ConnectDomain, RemoveDomain } from './domain-forms';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ done?: string | string[]; why?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Own domain for ${site.name}` };
}

/**
 * What an own domain changes, before it's added: the page's address now and
 * with a domain, and what stays the same (#591).
 */
function DomainPreview({ handleAddress }: { handleAddress: string }) {
  const address = (label: string, value: string, main: boolean) => (
    <div className="flex flex-col gap-1">
      <span className="text-lv-text-2 text-app-small font-semibold">
        {label}
      </span>
      <span
        className={`border-lv-line rounded-app-md flex items-center gap-2 border px-3 py-2 break-all ${
          main ? 'bg-lv-surface-2 font-semibold' : 'text-lv-text-2'
        }`}
      >
        <LockIcon aria-hidden="true" className="size-4 shrink-0" />
        {value}
      </span>
    </div>
  );
  return (
    <div data-domain-preview className="flex flex-col gap-4">
      <p className="m-0">
        Show your page at a domain you own, such as www.yourname.com.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {address('Now', handleAddress, false)}
        {address('With your own domain', 'www.yourname.com', true)}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-app-body m-0 font-semibold">What stays the same</h2>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          <li>
            Your {handleAddress} link stays. Links and QR codes you already
            shared keep working and take visitors to your domain.
          </li>
          <li>Your page, its sections, stats and short links don’t change.</li>
          <li>
            Remove your domain any time and your page is back at {handleAddress}
            .
          </li>
        </ul>
      </div>
    </div>
  );
}

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** What the page says after coming back from the checkout. */
function boughtWords(done: string | undefined, why: string | undefined) {
  switch (done) {
    case 'paid':
      return 'Thanks! Your own domain is on for a year. Type it below; if the box isn’t there yet, reload in a moment.';
    case 'not-paid':
      return 'Nothing was paid. Add your own domain whenever you’re ready.';
    case 'not-allowed':
      return 'Only the owner and admins can add a domain to this page.';
    case 'page-not-bought':
      return 'Make your page live first: your own domain is for pages that can go live.';
    case 'not-for-sale':
      return 'Own domains aren’t on sale right now.';
    case NOT_SOLD_HERE:
      return NOT_SOLD_HERE_WORDS;
    case PRICE_CHANGED:
      return PRICE_CHANGED_WORDS;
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
 * remove (`ownDomain`).
 */
export default async function DomainPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const access = await getSite(workspaceId);
  const { site, paid, allows, ownerName } = access;
  const db = await database();
  const offers = await listAddOns(workspaceId);
  const row = await loadDomain(db, site.id, offers, (domain) =>
    tellTeamLater({
      workspaceId,
      by: access.userId,
      notice: { kind: 'domain', domain },
    })
  );
  const offer = domainOffer(offers);
  const until = row?.paidUntil ?? paidUntilOf(offers) ?? null;
  const yearPaid = until !== null && domainPaid({ paidUntil: until });
  const price = offer ? priceWords(offer) : null;
  const handleAddress = siteAddress(site.handle);
  const open = domainsAreOpen();
  const said = boughtWords(first(query.done), first(query.why));
  const state = row ? domainState(row) : null;
  const canManage = allows('ownDomain');
  const days = until ? daysUntil(until) : null;
  const soon = days !== null && days > 0 && days <= REMIND_DAYS[0];

  const buyForm = (label: string) =>
    offer?.purchasable && offer.price ? (
      <Allowed access={access} action="buy">
        <BuyForm feature="domain" workspaceId={workspaceId}>
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <BuyButton
            className={buttonClasses('primary', 'self-start')}
            price={offer.price}
          >
            {label}
          </BuyButton>
        </BuyForm>
        <CancelLine />
      </Allowed>
    ) : null;

  return (
    <>
      <CheckoutReturn done={first(query.done)} />
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex max-w-180 flex-col gap-2">
          <Link
            href={`/sites/${workspaceId}/settings`}
            className="text-app-small self-start font-semibold underline"
          >
            Back to Settings
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
              Your own domain
            </h1>
            <GuideLink guide="own-domain" />
          </div>
        </div>
        <p role="status" className="m-0 max-w-180 font-semibold empty:hidden">
          {said}
        </p>
        {!canManage ? <ReadOnlyNotice ownerName={ownerName} /> : null}

        <section
          data-domain-state={state ?? (yearPaid ? 'no-domain' : 'not-bought')}
          className="bg-lv-surface border-lv-line rounded-app-lg flex max-w-180 flex-col gap-4 border p-5"
        >
          {!row ? (
            <>
              <DomainPreview handleAddress={handleAddress} />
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
                    Make your page live first
                  </Link>
                  .
                </p>
              ) : !yearPaid ? (
                <>
                  <p className="m-0">
                    {price
                      ? `It’s ${price} for this page, and we make the address secure for you.`
                      : 'Own domains aren’t on sale right now.'}{' '}
                    You need a domain of your own. You can buy one from a
                    company such as Namecheap, GoDaddy or Cloudflare.
                  </p>
                  {buyForm(
                    offer?.price
                      ? `Add your own domain, ${formatPrice(offer.price)} a year`
                      : 'Add your own domain'
                  )}
                </>
              ) : (
                <>
                  <p className="m-0">
                    Your own domain is on until {dayWords(until!)}. Type the
                    domain to use. An address that starts with www, such as
                    www.yourname.com, always works.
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
                <h2 className="text-app-body m-0 font-semibold break-all">
                  {row.hostname}
                </h2>
                <p className="text-lv-text-2 m-0">
                  {state === 'live'
                    ? `Live. Visitors to ${handleAddress} are sent here.`
                    : state === 'lapsed'
                      ? `Its year ended, so ${row.hostname} sends visitors to ${handleAddress}. Turn it back on to show your page here again.`
                      : 'Setting up. Your page stays at its levuche.page address until this is done.'}
                </p>
              </div>

              {state === 'checking' || state === 'pointing' ? (
                <>
                  <p className="m-0">
                    Add these two settings at the company you bought your domain
                    from, then choose Check again.
                    {/* words-ok: DNS, TTL. People look for them on that company’s screen. */}{' '}
                    Look for a page called DNS there. If it adds your domain to
                    the name by itself, type only the first part, such as
                    _levuche.www or www. Leave TTL on Auto.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="text-app-small w-full border-collapse text-left">
                      <thead>
                        <tr className="border-lv-line border-b-2">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Name</th>
                          <th className="py-2">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          data-record="txt"
                          className="border-lv-line border-b"
                        >
                          {/* words-ok: TXT. People pick it on the screen where they bought the domain. */}
                          <td className="py-2 pr-3 font-semibold">TXT</td>
                          <td className="py-2 pr-3 break-all">
                            {verifyName(row.hostname)}
                          </td>
                          <td className="py-2">
                            <span className="flex items-center gap-2 break-all">
                              {verifyValue(row.verifyCode)}
                              <CopyAddress
                                compact
                                label="Copy the first setting’s value"
                                address={verifyValue(row.verifyCode)}
                                url={verifyValue(row.verifyCode)}
                              />
                            </span>
                          </td>
                        </tr>
                        <tr data-record="cname">
                          {/* words-ok: CNAME. People pick it on the screen where they bought the domain. */}
                          <td className="py-2 pr-3 font-semibold">CNAME</td>
                          <td className="py-2 pr-3 break-all">
                            {row.hostname}
                          </td>
                          <td className="py-2">
                            <span className="flex items-center gap-2 break-all">
                              {CNAME_TARGET}
                              <CopyAddress
                                compact
                                label="Copy the second setting’s value"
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
                    <p className="text-app-small m-0">
                      Many companies can’t connect an address without www, like{' '}
                      {row.hostname}. If yours can’t, remove this one, add www.
                      {row.hostname} instead, and set {row.hostname} to forward
                      to it where you bought it.
                    </p>
                  ) : null}
                </>
              ) : null}

              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                <Check
                  name="You own the domain"
                  done={Boolean(row.verifiedAt)}
                  words="Waiting for the first setting"
                />
                <Check
                  name="It opens your page"
                  done={row.hostnameStatus === 'active'}
                  words={
                    row.verifiedAt
                      ? statusWords(row.hostnameStatus)
                      : 'After the first setting'
                  }
                />
                <Check
                  name="It’s secure, with the padlock"
                  done={row.sslStatus === 'active'}
                  words={
                    row.verifiedAt
                      ? statusWords(row.sslStatus)
                      : 'After the first setting'
                  }
                />
              </ul>
              {row.problem && state === 'pointing' ? (
                <p className="text-app-small m-0">
                  Cloudflare says: {row.problem}
                </p>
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
            className="bg-lv-surface border-lv-line rounded-app-lg flex max-w-180 flex-col gap-3 border p-5"
          >
            <h2 className="text-app-body m-0 font-semibold">Renewal</h2>
            {days !== null && days > 0 ? (
              <>
                <p className="m-0">
                  {`Paid until ${dayWords(until!)}${soon ? `, in ${days} ${days === 1 ? 'day' : 'days'}` : ''}.`}{' '}
                  {offer?.price
                    ? `Another year is ${formatPrice(offer.price)} and starts when this one ends, so you never lose days.`
                    : ''}
                </p>
                <p className="text-lv-text-2 text-app-small m-0">
                  If it isn’t renewed, your domain stays connected and sends
                  visitors to {handleAddress}. Add another year any time to show
                  your page there again.
                </p>
              </>
            ) : (
              <p className="m-0">
                {until ? `Your year ended on ${dayWords(until)}.` : 'Not paid.'}{' '}
                {offer?.price
                  ? `A new year is ${formatPrice(offer.price)} and starts the day you pay; your domain shows your page again at once.`
                  : ''}
              </p>
            )}
            {buyForm(
              days !== null && days > 0
                ? 'Keep your domain another year'
                : 'Turn your domain back on'
            )}
          </section>
        ) : null}
      </main>
    </>
  );
}
