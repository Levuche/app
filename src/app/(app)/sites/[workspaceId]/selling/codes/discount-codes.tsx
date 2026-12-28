'use client';

import { useSellerItems } from '@buildbase/sdk/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DotsIcon } from '@/components/app-icons';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { Card, CardHeader } from '@/components/app-ui/card';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { EmptyState } from '@/components/app-ui/empty-state';
import { Skeleton } from '@/components/app-ui/loading';
import { Menu } from '@/components/app-ui/menu';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { LocalTime } from '@/components/local-time';
import type { ChipTone } from '@/lib/app-ui';
import { formatPrice } from '@/lib/billing';
import { codeProducts } from '@/lib/selling/code-products';
import {
  type CodeCoupon,
  codeDates,
  type CodeDraft,
  changedTerms,
  cleanCode,
  codeInput,
  type CodeStanding,
  linksOf,
  shownCode,
  standingOfCode,
  withCode,
} from '@/lib/selling/codes';
import { PRODUCTS_READ_MAX } from '@/lib/selling/product-rows';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { keepCodesInStep } from './actions';
import { CodeForm } from './code-form';
import { useCodes } from './use-codes';

const WORDS = CREATOR_SELLING_WORDS.area.codes;
const FORM = 'discount-code';
const REMOVE = 'discount-code-remove';
/** Links offered in one code's menu, so it stays a menu. */
const LINKS_MOST = 5;

/** A product's name as a menu's one line has room for it. */
const short = (title: string) =>
  title.length > TITLE_MOST ? `${title.slice(0, TITLE_MOST - 1)}…` : title;
const TITLE_MOST = 28;

const TONES: Record<CodeStanding, ChipTone> = {
  active: 'ok',
  off: 'plain',
  scheduled: 'info',
  ended: 'plain',
  'used-up': 'plain',
};

/**
 * The page's discount codes (#263): each with what it takes off, on what,
 * how often it was used and until when, and what can be done with it. They
 * live in Buildbase, which checks the person and the terms on every change;
 * `canManage` (`sell`) only hides what they couldn't do anyway.
 */
export function DiscountCodes({
  workspaceId,
  siteId,
  canManage,
  buyPages,
}: {
  workspaceId: string;
  siteId: string;
  canManage: boolean;
  /** The live page's buy pages that take a code, by product. */
  buyPages: readonly { itemId: string; url: string }[];
}) {
  const toast = useToast();
  const { codes, done, failed, saving, refetch, create, update, remove } =
    useCodes(workspaceId);
  const read = useSellerItems(workspaceId, {
    page: 1,
    limit: PRODUCTS_READ_MAX,
  });
  // The SDK says "not loading" with none while the session is read.
  const [asked, setAsked] = useState(read.loading);
  if (read.loading && !asked) setAsked(true);
  const items = useMemo(
    () => codeProducts(read.items, CREATOR_SELLING_WORDS.price),
    [read.items]
  );
  const products =
    read.error && !items.products.length
      ? ('failed' as const)
      : !asked || (read.loading && !items.products.length)
        ? null
        : items.products;
  const titles = useMemo(
    () =>
      new Map(
        read.items.map((one) => [String(one._id), String(one.title ?? '')])
      ),
    [read.items]
  );
  // Once the products are read, so no link is offered without its name.
  const links = buyPages.flatMap((one) => {
    const title = titles.get(one.itemId);
    return title === undefined
      ? []
      : [{ ...one, title: title || WORDS.form.untitled }];
  });

  // The buy pages ask for a code by what was last kept for the page, so
  // it's kept again on opening this and after each change.
  const [behind, setBehind] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const keep = useCallback(async () => {
    setKeeping(true);
    const kept = await keepCodesInStep(workspaceId).catch(() => false);
    setKeeping(false);
    setBehind(!kept);
  }, [workspaceId]);
  useEffect(() => {
    let here = true;
    void keepCodesInStep(workspaceId)
      .catch(() => false)
      .then((kept) => {
        if (here) setBehind(!kept);
      });
    return () => {
      here = false;
    };
  }, [workspaceId]);

  const form = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<CodeCoupon | null>(null);
  const [refused, setRefused] = useState(false);
  // A new number each time it opens, so the form starts again: it's a new
  // dialog then, so it opens once that one is on the page.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (opened) form.current?.showModal();
  }, [opened]);
  const openForm = (coupon: CodeCoupon | null) => {
    setRefused(false);
    setEditing(coupon);
    setOpened((n) => n + 1);
  };
  const save = async (draft: CodeDraft) => {
    const changes = editing ? changedTerms(editing, draft) : null;
    const ended = editing
      ? changes && Object.keys(changes).length
        ? await update(editing._id, changes)
        : 'saved'
      : await create(codeInput(draft, siteId));
    setRefused(ended === 'failed');
    if (ended !== 'saved') {
      // Somebody else may have changed it, deleted it or made the same one.
      void refetch();
      return ended;
    }
    form.current?.close();
    if (editing) toast.show(WORDS.form.saved);
    else
      toast.show(WORDS.form.made(cleanCode(draft.code)), {
        detail: WORDS.form.madeDetail,
      });
    void keep();
    return ended;
  };

  const removal = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState<CodeCoupon | null>(null);
  const removeNow = async () => {
    if (!removing || saving) return;
    const ended = await remove(removing._id);
    removal.current?.close();
    if (ended !== 'saved') {
      toast.show(WORDS.failed, { tone: 'err' });
      void refetch();
      return;
    }
    toast.show(WORDS.removed);
    void keep();
  };
  // Its card says so at once, as its menu is closed by then.
  const [turning, setTurning] = useState<string | null>(null);
  const turn = async (coupon: CodeCoupon, active: boolean) => {
    if (saving) return;
    setTurning(coupon._id);
    const ended = await update(coupon._id, { active });
    setTurning(null);
    if (ended !== 'saved') {
      toast.show(WORDS.failed, { tone: 'err' });
      void refetch();
      return;
    }
    toast.show(active ? WORDS.nowOn : WORDS.nowOff);
    void keep();
  };
  const copy = async (text: string, said: string, detail?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(said, detail ? { detail } : undefined);
    } catch {
      toast.show(WORDS.cantCopy, { tone: 'err' });
    }
  };

  if (!done)
    return (
      <div data-discount-codes aria-busy className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  if (failed && !codes.length)
    return (
      <Card data-discount-codes>
        <EmptyState
          kind="error"
          headingLevel={3}
          title={WORDS.cantLoad}
          actions={
            <Button onClick={() => void refetch()}>{WORDS.tryAgain}</Button>
          }
        />
      </Card>
    );
  return (
    <div data-discount-codes className="flex min-w-0 flex-col gap-5">
      {behind && codes.length ? (
        <Banner
          tone="warn"
          title={WORDS.notInStep.title}
          action={
            <Button loading={keeping} onClick={() => void keep()}>
              {WORDS.tryAgain}
            </Button>
          }
        >
          {WORDS.notInStep.body}
        </Banner>
      ) : null}
      {canManage ? null : (
        <p className="text-lv-text-2 m-0">{WORDS.readOnly}</p>
      )}
      {codes.length ? (
        <section
          className="flex min-w-0 flex-col gap-3"
          aria-labelledby="discount-codes"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="discount-codes"
              className="text-app-heading text-lv-text m-0"
            >
              {WORDS.title}
            </h3>
            {canManage ? (
              <Button onClick={() => openForm(null)} data-discount-code-new>
                {WORDS.make}
              </Button>
            ) : null}
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {codes.map((coupon) => {
              const code = shownCode(coupon.code);
              return (
                <li key={coupon._id}>
                  <Code
                    coupon={coupon}
                    busy={turning === coupon._id}
                    titles={titles}
                    several={items.currencies.length > 1}
                    items={[
                      {
                        label: WORDS.copy,
                        onSelect: () => void copy(code, WORDS.copied),
                      },
                      ...linksOf(coupon, links)
                        .slice(0, LINKS_MOST)
                        .map((one) => ({
                          label: WORDS.copyLink(short(one.title)),
                          onSelect: () =>
                            void copy(
                              withCode(one.url, code),
                              WORDS.copiedLink,
                              WORDS.copiedLinkDetail
                            ),
                        })),
                      ...(canManage
                        ? [
                            {
                              label: WORDS.edit,
                              onSelect: () => openForm(coupon),
                            },
                            {
                              label: coupon.active
                                ? WORDS.turnOff
                                : WORDS.turnOn,
                              onSelect: () => void turn(coupon, !coupon.active),
                            },
                            {
                              label: WORDS.remove,
                              onSelect: () => {
                                setRemoving(coupon);
                                removal.current?.showModal();
                              },
                              destructive: true,
                            },
                          ]
                        : []),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <Card data-discount-codes-first>
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={WORDS.first.title}
            className="py-10"
            actions={
              canManage ? (
                <Button
                  look="primary"
                  onClick={() => openForm(null)}
                  data-discount-code-new
                >
                  {WORDS.make}
                </Button>
              ) : null
            }
          >
            <p className="m-0">
              {canManage ? WORDS.first.body : WORDS.first.bodyReadOnly}
            </p>
          </EmptyState>
        </Card>
      )}

      <Card>
        <CardHeader title={WORDS.howTitle} level={3} />
        <ul className="text-lv-text-2 m-0 flex max-w-180 list-disc flex-col gap-1 ps-5">
          {WORDS.how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Card>

      <CodeForm
        key={opened}
        ref={form}
        id={FORM}
        coupon={editing}
        others={codes
          .filter((one) => one._id !== editing?._id)
          .map((one) => shownCode(one.code))}
        products={products}
        titles={titles}
        currencies={items.currencies}
        saving={saving}
        refused={refused}
        onSave={save}
      />
      <ConfirmDialog
        ref={removal}
        id={REMOVE}
        title={WORDS.removeTitle(removing ? shownCode(removing.code) : '')}
        confirm={WORDS.remove}
        cancel={WORDS.keep}
        danger
        busy={saving}
        onConfirm={() => void removeNow()}
      >
        <p className="m-0">{WORDS.removeBody}</p>
      </ConfirmDialog>
    </div>
  );
}

/** One code: whether it works now, what it does, and its menu. */
function Code({
  coupon,
  busy,
  titles,
  several,
  items,
}: {
  coupon: CodeCoupon;
  /** Whether it's being turned on or off. */
  busy: boolean;
  /** Whether the page's prices are in more than one currency. */
  several: boolean;
  titles: ReadonlyMap<string, string>;
  items: Parameters<typeof Menu>[0]['items'];
}) {
  const code = shownCode(coupon.code);
  const standing = standingOfCode(coupon);
  const only = coupon.itemIds.length === 1 && titles.get(coupon.itemIds[0]!);
  const dates = codeDates(coupon);
  return (
    <Card data-discount-code={code} aria-busy={busy || undefined}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-app-body-strong text-lv-text m-0 break-all select-all">
              {code}
            </h4>
            <StatusChip tone={busy ? 'plain' : TONES[standing]}>
              {busy ? WORDS.saving : WORDS.standing[standing]}
            </StatusChip>
          </div>
          <p className="text-lv-text-2 m-0 [overflow-wrap:anywhere]">
            {[
              `${
                coupon.kind === 'percent'
                  ? WORDS.percent(String((coupon.percentBps ?? 0) / 100))
                  : WORDS.amount(
                      formatPrice({
                        amount: coupon.amount ?? 0,
                        currency: coupon.currency ?? 'usd',
                      })
                    )
              } ${
                !coupon.itemIds.length
                  ? several && coupon.kind === 'amount' && coupon.currency
                    ? WORDS.on.currency(coupon.currency.toUpperCase())
                    : WORDS.on.all
                  : only
                    ? WORDS.on.one(only)
                    : WORDS.on.some(coupon.itemIds.length)
              }`,
              WORDS.used(coupon.redeemed, coupon.maxRedemptions),
              ...(coupon.perBuyerOnce ? [WORDS.once] : []),
            ].join(', ')}
          </p>
          {dates.length ? (
            <p className="text-app-small text-lv-text-3 m-0">
              {dates.map(({ edge, at, past }, index) => (
                <span key={edge}>
                  {index ? ' · ' : ''}
                  {WORDS.dates[edge][past ? 'past' : 'ahead']}{' '}
                  <LocalTime iso={at} />
                </span>
              ))}
            </p>
          ) : null}
        </div>
        <Menu
          label={WORDS.more(code)}
          iconOnly
          trigger={<DotsIcon />}
          items={items}
        />
      </div>
    </Card>
  );
}
