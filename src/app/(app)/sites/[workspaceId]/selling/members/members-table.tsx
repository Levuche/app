'use client';

import { useSaaSAuth, useSalesApi } from '@buildbase/sdk/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { TableEmpty } from '@/components/data-table';
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/data-table/table';
import { LocalTime } from '@/components/local-time';
import { DialogActions, Sheet } from '@/components/sheet';
import { formatPrice } from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { ORDER_PARAM } from '../orders-table';
import type { MemberRow } from '@/lib/selling/members-list';
import { memberTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.members;
const COLUMNS = ['member', 'tier', 'next', 'status'] as const;

const priceOf = (row: MemberRow) =>
  WORDS.every[row.period](
    formatPrice({ amount: row.amount, currency: row.currency })
  );

/**
 * The date a member's row says, by how they stand. One element, since on a
 * phone a cell spreads its parts apart.
 */
function When({ row }: { row: MemberRow }) {
  if (row.next)
    return (
      <span>
        <LocalTime iso={row.next} />
        {row.movesTo ? (
          <span className="text-lv-text-2 text-app-small block">
            {WORDS.movesTo(row.movesTo)}
          </span>
        ) : null}
      </span>
    );
  if (!row.ends) return <span className="text-lv-text-3">{WORDS.noDate}</span>;
  return (
    <span>
      {row.group === 'ended' ? WORDS.ended : WORDS.ends}{' '}
      <LocalTime iso={row.ends} />
    </span>
  );
}

/**
 * The rows of Selling > Members (#386), and the sheet that ends one: at the
 * end of what they paid for, or now. Names and emails are never in session
 * recordings.
 */
export function MembersTable({
  workspaceId,
  canEnd,
  rows,
  empty,
  base,
  toolbar,
  footer,
}: {
  workspaceId: string;
  canEnd: boolean;
  rows: MemberRow[];
  /** What an empty list says. */
  empty: 'error' | 'first-use' | 'no-results';
  base: string;
  toolbar: ReactNode;
  footer: ReactNode;
}) {
  const [ending, setEnding] = useState<MemberRow | null>(null);
  const columns = canEnd ? COLUMNS.length + 1 : COLUMNS.length;
  return (
    <div data-clarity-mask="true" data-members className="min-w-0">
      <TableFrame toolbar={toolbar} footer={footer}>
        <Table label={WORDS.label} stack>
          <TableHeader>
            <TableRow>
              {COLUMNS.map((column) => (
                <TableHead key={column}>{WORDS.columns[column]}</TableHead>
              ))}
              {canEnd ? (
                <TableHead>
                  <span className="sr-only">{WORDS.columns.end}</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rows.length ? (
              empty === 'error' ? (
                <TableEmpty
                  colSpan={columns}
                  kind="error"
                  title={WORDS.cantLoad}
                  actions={
                    <a href={base} className={buttonClasses('outline')}>
                      {WORDS.tryAgain}
                    </a>
                  }
                />
              ) : empty === 'first-use' ? (
                <TableEmpty
                  colSpan={columns}
                  kind="first-use"
                  title={WORDS.none}
                >
                  {WORDS.noneLead}
                </TableEmpty>
              ) : (
                <TableEmpty
                  colSpan={columns}
                  kind="no-results"
                  title={WORDS.noneHere}
                />
              )
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} data-member={row.id}>
                  <TableCell>
                    <span className="block font-semibold [overflow-wrap:anywhere]">
                      {row.name ?? CREATOR_SELLING_WORDS.sales.noName}
                    </span>
                    {row.email ? (
                      <a
                        className="text-lv-text-2 hover:text-lv-link [overflow-wrap:anywhere] underline-offset-2 hover:underline"
                        href={`mailto:${row.email}`}
                      >
                        {row.email}
                      </a>
                    ) : null}
                  </TableCell>
                  <TableCell label={WORDS.columns.tier}>
                    <span>
                      <span className="[overflow-wrap:anywhere]">
                        {row.tier ?? row.title}
                      </span>
                      <span className="text-lv-text-2 block">
                        {priceOf(row)}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell label={WORDS.columns.next}>
                    <When row={row} />
                  </TableCell>
                  <TableCell
                    label={WORDS.columns.status}
                    data-member-group={row.group}
                  >
                    <StatusChip tone={memberTone(row.group)}>
                      {WORDS.groups[row.group]}
                    </StatusChip>
                  </TableCell>
                  {canEnd ? (
                    <TableCell>
                      {row.group === 'ended' ? null : (
                        <button
                          type="button"
                          data-member-end
                          className={buttonClasses('ghost')}
                          onClick={() => setEnding(row)}
                          aria-label={WORDS.end.open(
                            row.name ??
                              row.email ??
                              CREATOR_SELLING_WORDS.sales.noName
                          )}
                        >
                          {WORDS.end.button}
                        </button>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>
      <EndSheet
        workspaceId={workspaceId}
        row={ending}
        onClose={() => setEnding(null)}
      />
    </div>
  );
}

/** Asks how to end one membership, and ends it. */
function EndSheet({
  workspaceId,
  row,
  onClose,
}: {
  workspaceId: string;
  row: MemberRow | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const sales = useSalesApi();
  const ready = Boolean(useSaaSAuth().user?.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<'at_period_end' | 'now' | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (row && !el.open) el.showModal();
    if (!row && el.open) el.close();
  }, [row]);
  const close = () => {
    setFailed(false);
    onClose();
  };
  const end = async (mode: 'at_period_end' | 'now') => {
    if (!row) return;
    setBusy(mode);
    setFailed(false);
    try {
      await sales.cancelSubscription(workspaceId, row.id, mode);
      close();
      toast.show(mode === 'now' ? WORDS.end.endedNow : WORDS.end.endsLater);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };
  const later = row?.group !== 'ending';
  return (
    <Sheet
      ref={dialog}
      id="member-end"
      title={WORDS.end.title}
      onClose={() => {
        if (row) close();
      }}
    >
      {row ? (
        <div
          data-clarity-mask="true"
          data-member-ending={row.id}
          className="flex min-w-0 flex-col gap-4"
        >
          <p className="m-0 [overflow-wrap:anywhere]">
            {WORDS.end.who(
              row.name ?? row.email ?? CREATOR_SELLING_WORDS.sales.noName,
              row.tier ?? row.title
            )}
          </p>
          {later ? <p className="m-0">{WORDS.end.later}</p> : null}
          <p className="m-0">{WORDS.end.now}</p>
          <p className="text-lv-text-2 m-0">
            {WORDS.end.refund}{' '}
            <Link
              className="text-lv-link font-semibold underline underline-offset-2"
              href={`/sites/${workspaceId}/selling/orders?${ORDER_PARAM}=${row.orderId}`}
            >
              {WORDS.end.order}
            </Link>
            .
          </p>
          {failed ? (
            <p role="alert" className="m-0" data-member-end-failed>
              {WORDS.end.failed}
            </p>
          ) : null}
          <DialogActions>
            <button
              type="button"
              data-end-now
              className={buttonClasses(later ? 'outline' : 'primary')}
              disabled={busy !== null || !ready}
              onClick={() => void end('now')}
            >
              {busy === 'now' ? WORDS.end.ending : WORDS.end.nowButton}
            </button>
            {later ? (
              <button
                type="button"
                data-end-later
                className={buttonClasses('primary')}
                disabled={busy !== null || !ready}
                onClick={() => void end('at_period_end')}
              >
                {busy === 'at_period_end'
                  ? WORDS.end.ending
                  : WORDS.end.laterButton}
              </button>
            ) : null}
          </DialogActions>
        </div>
      ) : null}
    </Sheet>
  );
}
