import { SALE_SPLIT_LABELS, SaleSplit } from '@levuche/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TermsText } from '@/components/terms-text';
import { BuyButton } from '@/components/buy-button';
import { CancelLine } from '@/components/cancel-line';
import { CheckIcon } from '@/components/app-icons';
import { GuideLink } from '@/components/guide-link';
import { emailFirst, savePageHref } from '@/lib/guest';
import { formatPrice, priceValue, SITE_FEATURE } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { CREATOR_AGREEMENTS } from '@/lib/selling/decisions';
import { exampleSaleFor, feeExample } from '@/lib/selling/fee-example';
import { stripeEstimateFor } from '@/lib/selling/fees';
import { sellingPaths } from '@/lib/selling/gates';
import { SELLING_HELP } from '@/lib/selling/help-places';
import {
  type StartSelling,
  type StartStep,
  startStepWords,
} from '@/lib/selling/start-selling';
import type { StartAgreeOutcome } from '@/lib/selling/start-agree';
import { sellingVisible } from '@/lib/selling/switches';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { site as levuche } from '@/lib/site';
import { siteStore } from '@/lib/db';
import { readSellerContact, sellerDetailsOf } from '@/lib/seller-contact';
import { addOnFor, database, getSite } from '@/lib/sites';
import { WaitingRequests } from '@/components/waiting-requests';
import { PressOnce } from '@/components/press-once';
import { waitingRequests } from '@/lib/waiting-requests';
import { BuyForm } from '../../buy-form';
import { agreeOnStart } from '../actions';
import { productsOnPage, startSellingFor } from '../load';
import { ProductsTable } from '../products-table';
import { SellingStopped } from '../screen';
import { SellerContactForm } from '../seller-contact';
import { SellerPayments } from '../seller-screens';

const WORDS = CREATOR_SELLING_WORDS.startSelling;
const STEP = WORDS.steps;
const SPLIT = CREATOR_SELLING_WORDS.saleSplit;
const OUTCOMES = Object.keys(WORDS.outcome) as StartAgreeOutcome[];

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const hint = 'text-lv-text-2 text-app-small m-0';
const sellerTermsHref = `${levuche.websiteUrl}/${CREATOR_AGREEMENTS['seller-terms'].docSlug}`;
const levucheTermsHref = `${levuche.websiteUrl}/terms`;

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ done?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${WORDS.pageTitle}: ${site.name}` };
}

/** The page around each state: a title and what's said. */
function Frame({
  children,
  lead = true,
}: {
  children: ReactNode;
  /** The seller's line, for those who set up selling. */
  lead?: boolean;
}) {
  return (
    <main
      data-start-selling
      className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-5 p-4 md:p-6"
    >
      {/* The same heading as the other Selling screens, with their Help
          button (#1040). */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-180 flex-col gap-1">
          <h1 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
            {WORDS.title}
          </h1>
          {lead ? <p className="text-lv-text-2 m-0">{WORDS.lead}</p> : null}
        </div>
        <GuideLink {...SELLING_HELP.setup} />
      </div>
      {children}
    </main>
  );
}

/**
 * One step of the stepper (#1037): the step to do now is open as a card;
 * the others fold to one line, a done one with a tick, so the whole list
 * fits on a screen.
 */
function Step({
  step,
  start,
  children,
}: {
  step: StartStep;
  start: StartSelling;
  children?: ReactNode;
}) {
  // In the order they're done: who sells comes before payments while
  // Buildbase asks for it (#1554).
  const at = start.steps.findIndex((one) => one.step === step);
  const done = start.steps[at].done;
  const of = start.steps.length;
  const words = STEP[startStepWords(step, start.facts.needsDetails)];
  const current = start.current === step;
  const marker = (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full border font-semibold ${
        current ? 'size-8' : 'text-app-small size-6'
      } ${
        done
          ? 'bg-lv-success border-lv-success text-white'
          : current
            ? 'border-lv-text'
            : 'border-lv-line text-lv-text-2'
      }`}
    >
      {done ? <CheckIcon /> : at + 1}
    </span>
  );
  if (!current)
    return (
      <li
        id={step}
        data-step={step}
        data-step-state={done ? 'done' : 'later'}
        className="flex scroll-mt-4 items-center gap-3 px-1 py-1.5"
      >
        {marker}
        <span className={done ? 'text-lv-text' : 'text-lv-text-2'}>
          <span className="sr-only">{WORDS.stepOf(at + 1, of)}: </span>
          {done ? words.done : words.title}
        </span>
      </li>
    );
  return (
    <li
      id={step}
      data-step={step}
      data-step-state="current"
      aria-current="step"
      className="border-lv-line bg-lv-surface rounded-app-lg p-card my-2 flex scroll-mt-4 flex-col gap-3 border"
    >
      <div className="flex items-start gap-3">
        {marker}
        <div className="flex min-w-0 flex-col">
          <span className={hint}>{WORDS.stepOf(at + 1, of)}</span>
          <h2 className="text-app-heading m-0 font-semibold">{words.title}</h2>
        </div>
      </div>
      {children}
    </li>
  );
}

/**
 * Start selling (#187): the checklist the page's owner works through once
 * to sell from it, each step ticked when done: buy the page, agree to the
 * Seller terms, set up payments with Stripe, add the contact email, add
 * the policies, add a first product. While Buildbase asks who sells
 * (#1554), the contact step comes before payments and asks the legal name,
 * person or business and address too; payments then passes them to
 * Buildbase's own form (`sellerDetails`), so nothing is asked twice. Only the owner sees it (`connectPayouts`, decided in
 * #431); anyone else is told to ask them. Everything is read fresh and
 * fails closed: if anything didn't answer, nothing is ticked or offered.
 */
export default async function StartSellingPage({
  params,
  searchParams,
}: Props) {
  const { workspaceId } = await params;
  const access = await getSite(workspaceId);
  const { site, allows, ownerName, paid, isOwner } = access;
  const paths = sellingPaths(workspaceId);
  // Selling requests from agents (#786), first as the next step: Seller
  // terms and payments wait on the owner, what's on sale on an owner or
  // admin. A teammate whose agent asked sees who it waits on.
  const selling = async () =>
    (
      await waitingRequests([
        { workspaceId, seat: { isOwner, canSell: allows('sell') } },
      ])
    ).filter((item) => item.group === 'selling');

  if (!sellingVisible(site, process.env))
    return (
      <Frame lead={false}>
        <p className="m-0 max-w-180" data-not-open>
          {WORDS.notOpen}
        </p>
      </Frame>
    );
  if (!allows('connectPayouts'))
    return (
      <Frame lead={false}>
        <div className="flex max-w-180 flex-col gap-2" data-ask-owner>
          <p className="m-0 font-semibold">
            {WORDS.noBillingRights.title(ownerName)}
          </p>
          <p className="text-lv-text-2 m-0">{WORDS.noBillingRights.body}</p>
        </div>
        <WaitingRequests
          id="selling-requests"
          title="What your AI assistant asked"
          items={await selling()}
        />
      </Frame>
    );

  const start = await startSellingFor(access);
  if (!start)
    return (
      <Frame>
        <p role="alert" className="m-0 max-w-180" data-cant-check>
          {WORDS.cantCheck}
        </p>
      </Frame>
    );

  const done = (await searchParams).done;
  const said = OUTCOMES.find(
    (one) => one === (Array.isArray(done) ? done[0] : done)
  );
  const offer =
    start.current === 'buyPage' && !paid && allows('buy')
      ? await addOnFor(workspaceId, SITE_FEATURE)
      : null;
  const example =
    start.current === 'sellerTerms' && start.fee
      ? feeExample(
          exampleSaleFor(process.env.SELLING_FEE_EXAMPLE),
          start.fee.rule,
          stripeEstimateFor(process.env.STRIPE_FEE_ESTIMATE)
        )
      : null;
  const terms = start.terms?.state === 'ready' ? start.terms : null;
  // The contact as saved, so its step opens with it (and its `seen` is
  // what's there), and payments starts with who sells (#1554).
  const contact = readSellerContact(
    await siteStore(await database(), { workspaceId }).legal(site.id)
  );
  const needsDetails = Boolean(start.facts.needsDetails);
  const asks = await selling();
  // Ready, with a product already in a section: say so, not "add one".
  const shown =
    start.current === null &&
    Object.keys(await productsOnPage(access)).length > 0;

  const bodies: Record<StartStep, ReactNode> = {
    buyPage: (
      <>
        <p className="m-0">{STEP.buyPage.body}</p>
        {offer?.purchasable && offer.price ? (
          <BuyForm
            feature={SITE_FEATURE}
            workspaceId={workspaceId}
            className="flex flex-col gap-2"
          >
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <BuyButton
              className={buttonClasses('primary', 'self-start')}
              value={priceValue(offer.price)}
              currency={offer.price.currency}
            >
              {STEP.buyPage.button(formatPrice(offer.price))}
            </BuyButton>
            <p className={hint}>{STEP.buyPage.note}</p>
            <CancelLine />
          </BuyForm>
        ) : (
          <Link
            href={paths.buy}
            className={buttonClasses('primary', 'self-start')}
          >
            {STEP.buyPage.fromPublish}
          </Link>
        )}
      </>
    ),
    sellerTerms: (
      <>
        {!start.fee ? (
          <p data-fee-cant-show className="m-0">
            {WORDS.feeCantShow}
          </p>
        ) : example ? (
          <div data-fee-example className="flex flex-col gap-2">
            <p className="m-0">
              {STEP.sellerTerms.feeIntro(
                formatPrice({
                  amount: example.split.buyerPays,
                  currency: example.split.currency,
                })
              )}
            </p>
            <SaleSplit
              split={{ ...example.split, free: false }}
              labels={{
                buyerPays: SPLIT.buyerPays,
                fee: SPLIT.levucheFee(example.percent),
                stripeFee: SPLIT.cardFee,
                creatorGets: SPLIT.youGet,
                free: SALE_SPLIT_LABELS.free,
              }}
            />
            {start.feeYear.limit ? (
              <p data-fee-yearly-limit className="m-0">
                {SPLIT.yearlyLimit(formatPrice(start.feeYear.limit))}
              </p>
            ) : null}
            <p className={hint}>{SPLIT.payout}</p>
          </div>
        ) : (
          <p data-fee-cant-show className="m-0">
            {WORDS.feeCantShow}
          </p>
        )}
        {!terms ? (
          <p role="alert" data-terms-cant-show className="m-0">
            {WORDS.termsCantShow}
          </p>
        ) : (
          <>
            <details
              data-terms-text={terms.version}
              className="border-lv-line rounded-app-md border px-4 py-3"
            >
              <summary className="cursor-pointer font-semibold">
                {WORDS.termsText.summary}
              </summary>
              <div className="flex max-h-96 flex-col gap-3 overflow-y-auto pt-3">
                <p className={hint}>{WORDS.termsText.version(terms.version)}</p>
                <TermsText body={terms.body} />
              </div>
            </details>
            {start.fee ? (
              <form
                action={agreeOnStart}
                data-agree-form
                className="flex flex-col gap-3"
              >
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="version" value={terms.version} />
                <input type="hidden" name="textHash" value={terms.textHash} />
                <input
                  type="hidden"
                  name="feeRuleHash"
                  value={start.fee.hash}
                />
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    name="agree"
                    value="yes"
                    required
                    className="mt-1 size-5 shrink-0"
                  />
                  <span>
                    {STEP.sellerTerms.box.before}{' '}
                    <a
                      href={sellerTermsHref}
                      target="_blank"
                      rel="noopener"
                      className={link}
                    >
                      {STEP.sellerTerms.box.sellerTerms}
                    </a>{' '}
                    {STEP.sellerTerms.box.and}{' '}
                    <a
                      href={levucheTermsHref}
                      target="_blank"
                      rel="noopener"
                      className={link}
                    >
                      {STEP.sellerTerms.box.levucheTerms}
                    </a>
                  </span>
                </label>
                <PressOnce
                  busy="Saving…"
                  className={buttonClasses('primary', 'self-start')}
                >
                  {STEP.sellerTerms.button}
                </PressOnce>
              </form>
            ) : null}
          </>
        )}
      </>
    ),
    payments: (
      <>
        <p className="m-0">{STEP.payments.body}</p>
        <SellerPayments
          workspaceId={workspaceId}
          canManage
          pageName={site.name}
          sellerDetails={sellerDetailsOf(contact)}
          contactEmail={contact?.email}
        />
      </>
    ),
    contact: (
      <>
        <p className="m-0">
          {needsDetails ? STEP.whoSells.body : STEP.contact.body}
        </p>
        <SellerContactForm
          workspaceId={workspaceId}
          canManage={allows('sell')}
          saveFirst={
            emailFirst(access, 'sell') ? savePageHref(workspaceId) : null
          }
          contact={contact}
          needsLegalName={needsDetails}
        />
      </>
    ),
    policies: (
      <>
        <p className="m-0">{STEP.policies.body}</p>
        <ul data-policies className="m-0 flex list-none flex-col gap-1 p-0">
          {(['terms', 'refund', 'privacy'] as const).map((kind) => (
            <li key={kind} data-policy={kind}>
              <span className="font-semibold">{STEP.policies[kind]}</span>
              {': '}
              {start.facts.policies[kind]
                ? STEP.policies.written
                : start.facts.policyDrafts?.[kind]
                  ? STEP.policies.draft
                  : STEP.policies.notWritten}
            </li>
          ))}
        </ul>
        <Link
          href={paths.policies}
          className={buttonClasses('primary', 'self-start')}
        >
          {STEP.policies.button}
        </Link>
      </>
    ),
    firstProduct: (
      <>
        <p className="m-0">{STEP.firstProduct.body}</p>
        <ProductsTable
          workspaceId={workspaceId}
          canManage={allows('sell')}
          onPage={await productsOnPage(access)}
        />
      </>
    ),
  };

  return (
    <Frame>
      {said ? (
        <p
          role={said === 'agreed' ? 'status' : 'alert'}
          data-agree-outcome={said}
          className="m-0 max-w-180 font-semibold"
        >
          {said === 'agreed' && needsDetails && start.current === 'contact'
            ? WORDS.agreedWhoSells
            : WORDS.outcome[said]}
        </p>
      ) : null}

      <div className="max-w-2xl empty:hidden">
        <WaitingRequests
          id="selling-requests"
          title="Next: an AI assistant asks"
          items={asks}
        />
      </div>

      <div className="max-w-180 empty:hidden">
        <SellingStopped
          workspaceId={workspaceId}
          start={start}
          linkSetup={false}
        />
      </div>

      {start.current === null && !start.facts.stopped ? (
        <div
          data-ready={shown ? 'selling' : 'add-section'}
          className="border-lv-success bg-lv-surface rounded-app-lg p-card flex max-w-180 flex-col gap-3 border"
        >
          <p className="m-0 font-semibold">
            {shown ? WORDS.ready.selling : WORDS.ready.line}
          </p>
          <Link
            href={
              shown
                ? sellingTabPath(workspaceId, 'overview')
                : `/sites/${workspaceId}/edit`
            }
            className={buttonClasses('primary', 'self-start')}
          >
            {shown ? WORDS.ready.sellingButton : WORDS.ready.button}
          </Link>
        </div>
      ) : null}

      <ol
        aria-label={WORDS.stepsLabel}
        className="m-0 flex max-w-180 list-none flex-col gap-0.5 p-0 has-[[data-products-table]]:max-w-300"
      >
        {start.steps.map(({ step }) => (
          <Step key={step} step={step} start={start}>
            {bodies[step]}
          </Step>
        ))}
      </ol>
    </Frame>
  );
}
