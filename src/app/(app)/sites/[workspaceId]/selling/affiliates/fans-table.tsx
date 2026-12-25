'use client';

import { useProgramAffiliates } from '@buildbase/sdk/react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import {
  RowActions,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  type TableFilter,
  TableFilters,
  TableFrame,
  TableHead,
  TableHeader,
  TableLoading,
  TablePagination,
  TableRow,
  TableSearch,
} from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import {
  earnedOf,
  FAN_MOVES,
  FAN_STATES,
  type FanInTable,
  type FanMove,
  moneyWords,
} from '@/lib/selling/owner-program-form';
import { fanTone } from '@/lib/selling/status-tones';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { matchesSearch, pageOf, readTableQuery } from '@/lib/table';

const AREA = CREATOR_SELLING_WORDS.area.affiliates;
const WORDS = AREA.fans;
const REMOVE = 'affiliate-fan-remove';

/**
 * The fans in the page's programs, in the app's one table: search, status
 * filters and pages in the address. The owner says yes to who waits, and
 * pauses or removes the rest; Buildbase checks each move.
 */
export function FansTable({
  workspaceId,
  canManage,
  fans,
  manyPrograms,
  loading,
  failed,
  onChanged,
}: {
  workspaceId: string;
  canManage: boolean;
  fans: readonly FanInTable[];
  /** Name each fan's program only when there's more than one. */
  manyPrograms: boolean;
  loading: boolean;
  failed: boolean;
  onChanged: () => Promise<void>;
}) {
  const base = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const query = useMemo(
    () => readTableQuery(Object.fromEntries(params.entries())),
    [params]
  );
  // Only its `move`: the rows come from one read of every program.
  const { move, pendingId } = useProgramAffiliates(workspaceId, null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState<FanInTable | null>(null);

  const nameOf = (fan: FanInTable) => fan.name || fan.email || WORDS.noName;
  const searched = fans.filter((fan) =>
    matchesSearch(query.q, [fan.name, fan.email, fan.code, fan.program])
  );
  const state = FAN_STATES.find((one) => one === query.state) ?? '';
  const kept = { ...query, state };
  const shown = pageOf(
    state ? searched.filter((fan) => fan.status === state) : searched,
    query.page
  );
  const count = (status: string) =>
    searched.filter((fan) => fan.status === status).length;
  const filters: TableFilter[] = [
    { key: '', label: WORDS.all, count: searched.length },
    ...FAN_STATES.filter((one) => count(one) > 0 || one === state).map(
      (one) => ({
        key: one,
        label: WORDS.statuses[one],
        count: count(one),
      })
    ),
  ];

  const act = async (fan: FanInTable, action: FanMove) => {
    const moved = await move(fan.id, action);
    confirm.current?.close();
    if (!moved) {
      toast.show(WORDS.failed, { tone: 'err' });
      // It may have changed elsewhere: show it as it is now.
      void onChanged();
      return;
    }
    toast.show(WORDS.moved[action]);
    await onChanged();
  };
  const press = (fan: FanInTable, action: FanMove) => {
    if (action !== 'ban') return void act(fan, action);
    setRemoving(fan);
    confirm.current?.showModal();
  };

  const button = (fan: FanInTable, action: FanMove) => (
    <Button
      key={action}
      size="sm"
      look={
        action === 'approve'
          ? 'primary'
          : action === 'ban'
            ? 'danger'
            : 'secondary'
      }
      loading={pendingId === fan.id && action !== 'ban'}
      disabled={pendingId !== null}
      aria-label={WORDS.moveOf(WORDS.moves[action], nameOf(fan))}
      onClick={() => press(fan, action)}
      data-fan-move={action}
    >
      {WORDS.moves[action]}
    </Button>
  );

  const columns = 5 + (manyPrograms ? 1 : 0) + (canManage ? 1 : 0);
  return (
    <section
      className="flex min-w-0 flex-col gap-3"
      aria-labelledby="affiliate-fans"
      data-owner-affiliates-fans
    >
      <h3 id="affiliate-fans" className="text-app-heading text-lv-text m-0">
        {WORDS.title}
      </h3>
      <TableFrame
        toolbar={
          fans.length ? (
            <div className="flex w-full flex-col gap-3">
              <TableSearch
                query={kept}
                label={WORDS.search}
                placeholder={WORDS.searchHint}
              />
              <TableFilters
                base={base}
                query={kept}
                filters={filters}
                label={WORDS.filters}
              />
            </div>
          ) : undefined
        }
        footer={
          fans.length ? (
            <TablePagination
              base={base}
              query={kept}
              shown={shown}
              noun={WORDS.noun}
            />
          ) : undefined
        }
      >
        <Table label={WORDS.label} stack>
          <TableHeader>
            <TableRow>
              <TableHead>{WORDS.columns.fan}</TableHead>
              {manyPrograms ? (
                <TableHead>{WORDS.columns.program}</TableHead>
              ) : null}
              <TableHead>{WORDS.columns.status}</TableHead>
              <TableHead>{WORDS.columns.joined}</TableHead>
              <TableHead>{WORDS.columns.payPal}</TableHead>
              <TableHead numeric>{WORDS.columns.earned}</TableHead>
              {canManage ? (
                <TableHead>{WORDS.columns.actions}</TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableLoading columns={columns} rows={3} />
            ) : failed && !fans.length ? (
              <TableEmpty
                colSpan={columns}
                kind="error"
                title={WORDS.cantLoad}
                actions={
                  <Button onClick={() => void onChanged()}>
                    {AREA.tryAgain}
                  </Button>
                }
              />
            ) : !shown.rows.length ? (
              <TableEmpty
                colSpan={columns}
                kind={fans.length ? 'no-results' : 'first-use'}
                title={fans.length ? WORDS.noMatch : WORDS.none}
              >
                {fans.length ? WORDS.noMatchLead : WORDS.noneLead}
              </TableEmpty>
            ) : (
              shown.rows.map((fan) => {
                const [main, ...more] = FAN_MOVES[fan.status];
                return (
                  <TableRow key={fan.id} data-fan={fan.id}>
                    <TableCell>
                      <span className="flex min-w-32 flex-col">
                        <span className="text-lv-text font-semibold break-words">
                          {nameOf(fan)}
                        </span>
                        <span className="text-app-small text-lv-text-3 wrap-anywhere">
                          {WORDS.code(fan.code)}
                          {fan.name && fan.email ? `, ${fan.email}` : ''}
                        </span>
                      </span>
                    </TableCell>
                    {manyPrograms ? (
                      <TableCell label={WORDS.columns.program}>
                        {fan.program}
                      </TableCell>
                    ) : null}
                    <TableCell label={WORDS.columns.status}>
                      <StatusChip tone={fanTone(fan.status)}>
                        {WORDS.statuses[fan.status]}
                      </StatusChip>
                    </TableCell>
                    <TableCell label={WORDS.columns.joined}>
                      {fan.joinedAt ? (
                        <LocalTime iso={fan.joinedAt} style="date" />
                      ) : null}
                    </TableCell>
                    <TableCell label={WORDS.columns.payPal}>
                      <span
                        className={fan.payPal ? undefined : 'text-lv-text-2'}
                        data-fan-paypal={fan.payPal ? 'added' : 'none'}
                      >
                        {fan.payPal ? WORDS.payPal.added : WORDS.payPal.none}
                      </span>
                    </TableCell>
                    <TableCell label={WORDS.columns.earned} numeric>
                      {moneyWords(fan.totals, earnedOf) || (
                        <span className="text-lv-text-2">{WORDS.nothing}</span>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell label={WORDS.columns.actions}>
                        {main ? (
                          <RowActions
                            label={WORDS.more}
                            more={more.map((one) => button(fan, one))}
                          >
                            {button(fan, main)}
                          </RowActions>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableFrame>
      <ConfirmDialog
        ref={confirm}
        id={REMOVE}
        title={WORDS.removeTitle(removing ? nameOf(removing) : '')}
        confirm={WORDS.moves.ban}
        cancel={WORDS.keep}
        danger
        busy={pendingId !== null}
        onConfirm={() => {
          if (removing) void act(removing, 'ban');
        }}
      >
        <p className="m-0">
          {removing?.status === 'pending' ? WORDS.refuseBody : WORDS.removeBody}
        </p>
      </ConfirmDialog>
    </section>
  );
}
