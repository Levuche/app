'use client';

import {
  type AffiliateProgramView,
  useSellerAffiliatePrograms,
} from '@buildbase/sdk/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DotsIcon } from '@/components/app-icons';
import { Banner } from '@/components/app-ui/banner';
import { Button, ButtonLink } from '@/components/app-ui/button';
import { Card, CardHeader, Metric } from '@/components/app-ui/card';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { EmptyState } from '@/components/app-ui/empty-state';
import { Skeleton } from '@/components/app-ui/loading';
import { Menu } from '@/components/app-ui/menu';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { CopyAddress } from '@/components/copy-address';
import { formatPrice } from '@/lib/billing';
import { joinProgramPath } from '@/lib/selling/owner-affiliates';
import {
  earnedOf,
  FANS_CHANGED,
  LIMITS,
  moneyWords,
  totalsOf,
} from '@/lib/selling/owner-program-form';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { keepPageInStep } from './actions';
import { FansTable } from './fans-table';
import { ProgramForm } from './program-form';
import { useFans } from './use-fans';

const WORDS = CREATOR_SELLING_WORDS.area.affiliates;
const FORM = 'affiliate-program';
const REMOVE = 'affiliate-program-remove';

/**
 * The page's own affiliate programs (app#1022): the programs and their
 * links to join, the page's own affiliate page, what fans earned, and the
 * fans, with those waiting for the owner first. The programs live in
 * Buildbase, which checks the person and Levuche's limits on every change;
 * `canManage` (`sell`) only hides what they couldn't do anyway.
 */
export function OwnerAffiliates({
  workspaceId,
  canManage,
  appUrl,
  pageUrl,
  live,
}: {
  workspaceId: string;
  canManage: boolean;
  appUrl: string;
  /** The programs' page on the creator's address. */
  pageUrl: string;
  /** The creator's page is live, so its links to join open. */
  live: boolean;
}) {
  const toast = useToast();
  const programs = useSellerAffiliatePrograms(workspaceId);
  const people = useFans(workspaceId);
  const fans = people.data;
  // The fans were answered, or a program went: the menu counts again too.
  const readAgain = async () => {
    window.dispatchEvent(new Event(FANS_CHANGED));
    await people.refetch();
  };
  // The SDK says "not loading" with none while the session is read: wait
  // for the first answer, so "No programs" never shows for a moment.
  const [asked, setAsked] = useState(programs.loading);
  if (programs.loading && !asked) setAsked(true);
  const waiting = !asked || (programs.loading && !programs.data.length);

  // The page's footer links to an open program by what was last kept for
  // it, so it's kept again on opening this and after each change.
  const [behind, setBehind] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const keep = useCallback(async () => {
    setKeeping(true);
    const kept = await keepPageInStep(workspaceId).catch(() => false);
    setKeeping(false);
    setBehind(!kept);
  }, [workspaceId]);
  useEffect(() => {
    let here = true;
    void keepPageInStep(workspaceId)
      .catch(() => false)
      .then((kept) => {
        if (here) setBehind(!kept);
      });
    return () => {
      here = false;
    };
  }, [workspaceId]);

  const form = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<AffiliateProgramView | null>(null);
  // A new number each time it opens, so the form starts again: it's a new
  // dialog then, so it opens once that one is on the page.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (opened) form.current?.showModal();
  }, [opened]);
  const openForm = (program: AffiliateProgramView | null) => {
    programs.resetError();
    setEditing(program);
    setOpened((n) => n + 1);
  };

  const remove = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState<AffiliateProgramView | null>(null);

  const turn = async (program: AffiliateProgramView, active: boolean) => {
    // One change at a time: a second press while one is saved is no failure.
    if (programs.pending) return;
    const saved = await programs.update(program._id, { active });
    if (!saved) {
      toast.show(WORDS.program.failed, { tone: 'err' });
      return;
    }
    toast.show(active ? WORDS.program.nowOpen : WORDS.program.nowPaused);
    void keep();
  };
  const removeNow = async () => {
    if (!removing) return;
    const gone = await programs.remove(removing._id);
    remove.current?.close();
    if (!gone) {
      toast.show(WORDS.program.failed, { tone: 'err' });
      return;
    }
    toast.show(WORDS.program.removed);
    void keep();
    void readAgain();
  };

  const rows = programs.data;
  const open = rows.some((one) => one.active && one.join !== 'invite');
  const earned = totalsOf(fans);
  const full = rows.length >= LIMITS.programs;

  if (waiting)
    return (
      <div data-owner-affiliates aria-busy className="flex flex-col gap-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  if (programs.error && !rows.length)
    return (
      <Card data-owner-affiliates>
        <EmptyState
          kind="error"
          headingLevel={3}
          title={WORDS.cantLoad}
          actions={
            <Button onClick={() => void programs.refetch()}>
              {WORDS.tryAgain}
            </Button>
          }
        />
      </Card>
    );
  return (
    <div data-owner-affiliates className="flex min-w-0 flex-col gap-5">
      {!live ? (
        <Banner
          tone="warn"
          title={WORDS.notLive.title}
          action={
            canManage ? (
              <ButtonLink href={`/sites/${workspaceId}/publish`}>
                {WORDS.notLive.button}
              </ButtonLink>
            ) : null
          }
        >
          {WORDS.notLive.body}
        </Banner>
      ) : behind ? (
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

      {rows.length ? (
        <section
          className="flex min-w-0 flex-col gap-3"
          aria-labelledby="affiliate-programs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="affiliate-programs"
              className="text-app-heading text-lv-text m-0"
            >
              {WORDS.programs}
            </h3>
            {canManage && !full ? (
              <Button onClick={() => openForm(null)} data-owner-affiliates-new>
                {WORDS.make}
              </Button>
            ) : null}
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((program) => (
              <li key={program._id}>
                <Program
                  program={program}
                  url={`${appUrl}${joinProgramPath(program._id)}`}
                  canManage={canManage}
                  onEdit={() => openForm(program)}
                  onTurn={(active) => void turn(program, active)}
                  onRemove={() => {
                    setRemoving(program);
                    remove.current?.showModal();
                  }}
                />
              </li>
            ))}
          </ul>
          {canManage && full ? (
            <p className="text-app-small text-lv-text-3 m-0">{WORDS.full}</p>
          ) : null}
        </section>
      ) : (
        <Card data-owner-affiliates-first>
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
                  data-owner-affiliates-new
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

      {open ? (
        <Card data-owner-program-page>
          <CardHeader title={WORDS.page} level={3} />
          <p className="text-lv-text-2 m-0">{WORDS.pageHint}</p>
          <LinkLine url={pageUrl} label={WORDS.copyPage} />
        </Card>
      ) : null}

      {earned.some((one) => earnedOf(one) > 0) ? (
        <Card data-owner-affiliates-earned>
          <CardHeader title={WORDS.earned.title} level={3} />
          <div className="grid gap-4 sm:grid-cols-3">
            {(['held', 'ready', 'paid'] as const).map((part) => (
              <Metric
                key={part}
                label={WORDS.earned[part]}
                value={
                  moneyWords(earned, (one) => one[part]) ||
                  formatPrice({ amount: 0, currency: earned[0]!.currency })
                }
              />
            ))}
          </div>
        </Card>
      ) : null}

      {rows.length ? (
        <FansTable
          workspaceId={workspaceId}
          canManage={canManage}
          fans={fans}
          manyPrograms={rows.length > 1}
          loading={!people.done}
          failed={people.failed}
          onChanged={readAgain}
        />
      ) : null}

      <Card>
        <CardHeader title={WORDS.howTitle} level={3} />
        <ol className="text-lv-text-2 m-0 flex max-w-180 list-decimal flex-col gap-1 ps-5">
          {WORDS.how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </Card>

      <ProgramForm
        key={opened}
        ref={form}
        id={FORM}
        program={editing}
        saving={programs.pending === 'create' || programs.pending === 'update'}
        refused={programs.actionError ? programs.problems : null}
        onSave={async (input) => {
          const saved = editing
            ? await programs.update(editing._id, input)
            : await programs.create(input);
          if (!saved) return;
          form.current?.close();
          toast.show(
            editing ? WORDS.form.saved : WORDS.form.made,
            editing ? undefined : { detail: WORDS.form.madeDetail }
          );
          void keep();
        }}
      />
      <ConfirmDialog
        ref={remove}
        id={REMOVE}
        title={WORDS.program.removeTitle(removing?.name ?? '')}
        confirm={WORDS.program.remove}
        cancel={WORDS.program.keep}
        danger
        busy={programs.pending === 'remove'}
        onConfirm={() => void removeNow()}
      >
        <p className="m-0">{WORDS.program.removeBody}</p>
      </ConfirmDialog>
    </div>
  );
}

/** An address to share, whole, and its copy button. */
function LinkLine({ url, label }: { url: string; label: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-lv-text min-w-0 break-all select-all">
        {url.replace(/^https?:\/\//, '')}
      </span>
      <CopyAddress address={url} url={url} label={label} />
    </div>
  );
}

/** One program: whether it's open, what it pays, and its link to join. */
function Program({
  program,
  url,
  canManage,
  onEdit,
  onTurn,
  onRemove,
}: {
  program: AffiliateProgramView;
  url: string;
  canManage: boolean;
  onEdit: () => void;
  onTurn: (active: boolean) => void;
  onRemove: () => void;
}) {
  const say = WORDS.program;
  const pays =
    program.kind === 'percent'
      ? say.pays((program.percentBps ?? 0) / 100)
      : say.fixed(
          formatPrice({
            amount: program.fixedAmount ?? 0,
            currency: program.currency ?? 'usd',
          })
        );
  return (
    <Card data-owner-program={program._id}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-app-body-strong text-lv-text m-0 break-words">
              {program.name}
            </h4>
            <StatusChip tone={program.active ? 'ok' : 'plain'}>
              {program.active ? say.open : say.paused}
            </StatusChip>
          </div>
          <p className="text-lv-text-2 m-0">
            {[
              pays,
              say.held(program.holdDays),
              say.join[program.join],
              say.fans(program.affiliates),
            ].join(', ')}
          </p>
        </div>
        {canManage ? (
          <Menu
            label={say.more(program.name)}
            iconOnly
            trigger={<DotsIcon />}
            items={[
              { label: say.edit, onSelect: onEdit },
              {
                label: program.active ? say.pause : say.resume,
                onSelect: () => onTurn(!program.active),
              },
              { label: say.remove, onSelect: onRemove, destructive: true },
            ]}
          />
        ) : null}
      </div>
      {program.active ? (
        <div data-owner-affiliates-links>
          <LinkLine url={url} label={say.copy} />
        </div>
      ) : (
        <p className="text-lv-text-2 m-0 mt-2">{say.pausedHint}</p>
      )}
    </Card>
  );
}
