'use client';

import { useMemo, useRef, useState } from 'react';
import { PencilIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import { DateField } from '@/components/app-ui/date-field';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { SelectField, TextField } from '@/components/app-ui/field';
import { TimeField } from '@/components/app-ui/time-field';
import { StatusChip } from '@/components/app-ui/status';
import { IconButton } from '@/components/icon-button';
import type { Draft, OutlineItem } from '@/lib/courses/builder/outline-queue';
import { dayWords, momentWords, waitWords } from '@/lib/courses/builder/say';
import { zoneName } from '@/lib/courses/builder/languages';
import {
  type Group,
  type Plan,
  planned,
  scheduleOf,
} from '@/lib/courses/builder/schedule';
import { placesOf } from '@/lib/courses/opens';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { ItemSettings } from './item-settings';
import { SaveNotes } from './save-notes';
import { useOutline } from './use-outline';

const WORDS = COURSE_WORDS.schedule;

/**
 * The whole course by day (docs/COURSES.md, "The builder"): what somebody
 * sees who buys and starts on one day, from the same rules their page asks.
 * One lesson is changed by its pencil, all of them by a plan.
 */
export function ScheduleView({
  workspaceId,
  courseId,
  draft,
  timezone,
  today,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  draft: Draft;
  timezone: string;
  /** Today where the course is. */
  today: string;
  canEdit: boolean;
}) {
  const { items, state, message, ops } = useOutline({
    workspaceId,
    courseId,
    draft,
  });
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState<string | null>(null);
  const { groups, opening } = useMemo(
    () => scheduleOf(items, { timezone, day: day || today }),
    [items, timezone, day, today]
  );
  const places = useMemo(() => placesOf(items), [items]);
  const titleOf = (id: string) => places.get(id)?.title;
  if (!items.some((one) => one.kind !== 'section'))
    return <p className="m-0">{WORDS.none}</p>;

  const line = (id: string) => {
    const item = places.get(id)!;
    const state = opening.get(id)!;
    const above = places
      .line(id)
      .slice(1)
      .map((one) => one.title)
      .reverse()
      .join(' › ');
    return (
      <li
        key={id}
        data-scheduled={id}
        className="border-lv-line flex min-w-0 items-center gap-2 border-b py-1.5 last:border-b-0"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words">{item.title}</span>
            {state.t === 'start' && state.free ? (
              <StatusChip tone="ok">{WORDS.free}</StatusChip>
            ) : null}
          </span>
          {above ? (
            <span className="text-lv-text-3 text-app-small block break-words">
              {above}
            </span>
          ) : null}
          {state.t === 'waits' ? (
            <span className="text-lv-text-2 text-app-small block">
              {state.for
                .map((wait) => waitWords(wait, titleOf, timezone))
                .join(' · ')}
            </span>
          ) : null}
        </span>
        {canEdit ? (
          <IconButton
            label={WORDS.change(item.title)}
            icon={<PencilIcon size={16} />}
            onClick={() => setOpen(id)}
          />
        ) : null}
      </li>
    );
  };
  const headOf = (group: Group) =>
    group.t === 'start'
      ? WORDS.start
      : group.t === 'waits'
        ? WORDS.waits
        : WORDS.day(group.day);

  return (
    <div
      data-schedule
      data-save={state}
      className="flex min-w-0 flex-col gap-6"
    >
      {canEdit ? (
        <SaveNotes
          state={state}
          message={message}
          clash={null}
          onAgain={() => void ops.again()}
          onChoose={() => {}}
        />
      ) : null}
      {canEdit ? (
        <PlanForm items={items} onUse={(rules) => ops.saveRules(rules)} />
      ) : null}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="max-w-60">
          <DateField
            label={WORDS.from}
            value={day}
            today={today}
            onChange={setDay}
          />
        </div>
        <p className="text-lv-text-2 text-app-small m-0">
          {WORDS.zone(zoneName(timezone))}
        </p>
        <ol className="m-0 flex min-w-0 list-none flex-col gap-4 p-0">
          {groups.map((group) => (
            <li
              key={group.t === 'day' ? `day-${group.day}` : group.t}
              data-group={group.t === 'day' ? group.day : group.t}
              className="border-lv-line rounded-app-lg min-w-0 border [contain-intrinsic-size:auto_120px] [content-visibility:auto]"
            >
              <h3 className="border-lv-line text-app-body m-0 flex flex-wrap items-baseline gap-x-3 border-b px-3 py-2 font-semibold">
                {headOf(group)}
                {group.t === 'day' ? (
                  <span className="text-lv-text-2 text-app-small font-normal">
                    {momentWords(group.at, timezone)}
                  </span>
                ) : group.t === 'waits' ? (
                  <span className="text-lv-text-2 text-app-small font-normal">
                    {WORDS.waitsIntro}
                  </span>
                ) : (
                  <span className="text-lv-text-2 text-app-small font-normal">
                    {dayWords(day || today)}
                  </span>
                )}
              </h3>
              <ul className="m-0 list-none px-3 py-1">
                {group.items.map(line)}
              </ul>
            </li>
          ))}
        </ol>
      </div>
      {canEdit ? (
        <ItemSettings
          item={items.find((one) => one.id === open) ?? null}
          items={items}
          timezone={timezone}
          only="opens"
          onChange={(id, rules) => ops.edit(id, { rules })}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** One plan for all of it: at once, a bit at a time, or in order. */
function PlanForm({
  items,
  onUse,
}: {
  items: readonly OutlineItem[];
  onUse: (rules: Record<string, OutlineItem['rules']>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState<Plan['t'] | null>(null);
  const [what, setWhat] = useState<'sections' | 'lessons'>('sections');
  const [days, setDays] = useState('7');
  const [clock, setClock] = useState<'bought' | 'first_opened'>('first_opened');
  const [at, setAt] = useState('');
  const every = Number(days);
  const fits =
    plan !== null &&
    (plan !== 'every' ||
      (Number.isSafeInteger(every) && every >= 1 && every <= 365));
  const rules = useMemo(
    () =>
      plan && fits
        ? planned(items, {
            t: plan,
            what,
            days: every,
            clock,
            at: at || undefined,
          })
        : {},
    [items, plan, fits, what, every, clock, at]
  );
  const changes = Object.keys(rules).length;
  return (
    <section
      aria-labelledby="schedule-plan"
      data-plan
      className="border-lv-line rounded-app-lg flex max-w-180 min-w-0 flex-col gap-4 border p-4"
    >
      <h3 id="schedule-plan" className="text-lead m-0 font-semibold">
        {WORDS.plan.title}
      </h3>
      <div
        role="radiogroup"
        aria-labelledby="schedule-plan"
        className="flex flex-col gap-2"
      >
        {(['all', 'every', 'order'] as const).map((one) => (
          <Radio
            key={one}
            name="plan"
            value={one}
            label={WORDS.plan[one]}
            hint={WORDS.plan[`${one}Hint`]}
            checked={plan === one}
            onChange={() => setPlan(one)}
          />
        ))}
      </div>
      {plan === 'every' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={WORDS.plan.what}
            value={what}
            onChange={(event) => setWhat(event.target.value as typeof what)}
          >
            <option value="sections">{WORDS.plan.sections}</option>
            <option value="lessons">{WORDS.plan.lessons}</option>
          </SelectField>
          <TextField
            label={WORDS.plan.days}
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
          <SelectField
            label={WORDS.plan.clock}
            value={clock}
            onChange={(event) => setClock(event.target.value as typeof clock)}
          >
            <option value="first_opened">
              {COURSE_WORDS.opens.clocks.first_opened}
            </option>
            <option value="bought">{COURSE_WORDS.opens.clocks.bought}</option>
          </SelectField>
          <TimeField
            label={WORDS.plan.at}
            optional
            hint={COURSE_WORDS.opens.atHint}
            value={at}
            onChange={setAt}
          />
        </div>
      ) : null}
      {plan ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            look="primary"
            disabled={!fits || !changes}
            onClick={() => dialog.current?.showModal()}
            data-use-plan
          >
            {WORDS.plan.go}
          </Button>
          {fits && !changes ? (
            <p role="status" className="text-lv-text-2 m-0">
              {WORDS.plan.same}
            </p>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        ref={dialog}
        id="use-plan"
        title={WORDS.plan.confirm}
        confirm={WORDS.plan.go}
        onConfirm={() => {
          onUse(rules);
          dialog.current?.close();
        }}
      >
        <p className="m-0">{WORDS.plan.replaces(changes)}</p>
        <p className="m-0">{WORDS.plan.live}</p>
      </ConfirmDialog>
    </section>
  );
}
