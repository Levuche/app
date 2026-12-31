'use client';

import { useId, useState } from 'react';
import { CloseIcon, PlusIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { DateField } from '@/components/app-ui/date-field';
import { SelectField, TextField } from '@/components/app-ui/field';
import { TimeField } from '@/components/app-ui/time-field';
import { IconButton } from '@/components/icon-button';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { placesOf } from '@/lib/courses/opens';
import {
  type Availability,
  checkItemRules,
  type Clock,
  WEEKDAYS,
  type Weekday,
} from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.opens;
/** Dated groups come later: until then nothing counts from their first day. */
const CLOCKS_NOW: readonly Clock[] = ['bought', 'first_opened', 'let_in'];

type Known = Exclude<Availability, { t: 'unknown' }>;
type Kind = Known['t'];
interface Line {
  key: number;
  rule: Availability;
}

const START: Record<Kind, Availability> = {
  now: { t: 'now' },
  after_days: { t: 'after_days', days: 7, clock: 'first_opened' },
  on_date: { t: 'on_date', date: '' },
  after_item: { t: 'after_item', item: '' },
  passed_item: { t: 'passed_item', item: '' },
  by_hand: { t: 'by_hand' },
  after_finish: { t: 'after_finish' },
};

const fits = (rule: Availability) =>
  rule.t === 'unknown' ||
  checkItemRules({ availability: [rule] }, 'section').ok;

/**
 * When something opens: no rule for "right away", or one or more that must
 * all be true. A rule that isn't finished waits here and is said to: until
 * then the lesson keeps the rules it had, so none opens by accident.
 */
export function OpensRules({
  value,
  onChange,
  items,
  self,
  disabled,
}: {
  value: readonly Availability[];
  onChange: (rules: Availability[]) => void;
  items: readonly OutlineItem[];
  /** The lesson or section these are about. */
  self: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [next, setNext] = useState(value.length);
  const [lines, setLines] = useState<Line[]>(() =>
    value.filter((rule) => rule.t !== 'now').map((rule, key) => ({ key, rule }))
  );
  const places = placesOf(items);
  // Never itself, what it's in, or what is in it.
  const near = new Set(
    [...places.line(self), ...places.under(self)].map((one) => one.id)
  );
  const others = items.filter((one) => !near.has(one.id));

  const change = (all: Line[]) => {
    setLines(all);
    if (all.every((one) => fits(one.rule)))
      onChange(all.map((one) => one.rule));
  };
  const set = (key: number, rule: Availability) =>
    change(lines.map((one) => (one.key === key ? { key, rule } : one)));

  return (
    <fieldset
      disabled={disabled}
      data-opens
      className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
    >
      <legend className="text-app-label text-lv-text mb-1 p-0 font-semibold">
        {COURSE_WORDS.settings.opens}
      </legend>
      {lines.length === 0 ? (
        <p className="text-lv-text-2 m-0">{WORDS.now}</p>
      ) : lines.length > 1 ? (
        <p className="text-lv-text-2 m-0">{WORDS.all}</p>
      ) : null}
      {lines.map(({ key, rule }) => (
        <div
          key={key}
          data-rule={rule.t}
          className="border-lv-line rounded-app-lg flex min-w-0 flex-col gap-3 border p-3"
        >
          <div className="flex items-end gap-2">
            {rule.t === 'unknown' ? (
              <p className="text-lv-text-2 m-0 flex-1">{WORDS.unknown}</p>
            ) : (
              <SelectField
                label={WORDS.kind}
                className="min-w-0 flex-1"
                value={rule.t}
                onChange={(event) =>
                  set(key, START[event.target.value as Kind])
                }
              >
                {(Object.keys(WORDS.kinds) as Kind[])
                  .filter((kind) => kind !== 'now')
                  .map((kind) => (
                    <option key={kind} value={kind}>
                      {WORDS.kinds[kind]}
                    </option>
                  ))}
              </SelectField>
            )}
            <IconButton
              label={WORDS.remove}
              icon={<CloseIcon size={16} />}
              onClick={() => change(lines.filter((one) => one.key !== key))}
            />
          </div>
          <RuleFields
            rule={rule}
            items={others}
            onChange={(changed) => set(key, changed)}
          />
          {fits(rule) ? null : (
            <p role="status" className="text-lv-text-2 text-app-small m-0">
              {WORDS.unfinished}
            </p>
          )}
        </div>
      ))}
      {lines.length < 10 ? (
        <span>
          <Button
            size="sm"
            id={`${id}-add`}
            data-add-rule
            onClick={() => {
              setNext(next + 1);
              change([...lines, { key: next, rule: START.after_days }]);
            }}
          >
            <PlusIcon size={16} />
            {WORDS.add}
          </Button>
        </span>
      ) : null}
    </fieldset>
  );
}

function RuleFields({
  rule,
  items,
  onChange,
}: {
  rule: Availability;
  items: readonly OutlineItem[];
  onChange: (rule: Availability) => void;
}) {
  const hour = (at: string | undefined, set: (at?: string) => void) => (
    <TimeField
      label={WORDS.at}
      optional
      hint={WORDS.atHint}
      value={at ?? ''}
      onChange={(value) => set(value || undefined)}
    />
  );
  switch (rule.t) {
    case 'after_days':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={WORDS.days}
            type="number"
            inputMode="numeric"
            min={0}
            max={3650}
            value={Number.isNaN(rule.days) ? '' : rule.days}
            onChange={(event) =>
              onChange({
                ...rule,
                days:
                  event.target.value === '' ? NaN : Number(event.target.value),
              })
            }
          />
          <SelectField
            label={WORDS.clock}
            value={rule.clock}
            onChange={(event) =>
              onChange({ ...rule, clock: event.target.value as Clock })
            }
          >
            {[
              ...CLOCKS_NOW,
              ...(CLOCKS_NOW.includes(rule.clock) ? [] : [rule.clock]),
            ].map((clock) => (
              <option key={clock} value={clock}>
                {WORDS.clocks[clock]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={WORDS.weekday}
            value={rule.weekday ?? ''}
            onChange={(event) =>
              onChange({
                ...rule,
                weekday: (event.target.value || undefined) as
                  Weekday | undefined,
              })
            }
          >
            <option value="">{WORDS.anyDay}</option>
            {WEEKDAYS.map((day) => (
              <option key={day} value={day}>
                {WORDS.weekdays[day]}
              </option>
            ))}
          </SelectField>
          {hour(rule.at, (at) => onChange({ ...rule, at }))}
        </div>
      );
    case 'on_date':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            label={WORDS.date}
            value={rule.date.slice(0, 10)}
            onChange={(date) => onChange({ ...rule, date })}
          />
          {hour(rule.at, (at) => onChange({ ...rule, at }))}
        </div>
      );
    case 'after_item':
    case 'passed_item': {
      const choices =
        rule.t === 'after_item'
          ? items
          : items.filter(
              (one) => one.kind === 'quiz' || one.kind === 'assignment'
            );
      return (
        <SelectField
          label={WORDS.item}
          value={choices.some((one) => one.id === rule.item) ? rule.item : ''}
          onChange={(event) => onChange({ ...rule, item: event.target.value })}
        >
          <option value="">{WORDS.pickItem}</option>
          {choices.map((one) => (
            <option key={one.id} value={one.id}>
              {one.title}
            </option>
          ))}
        </SelectField>
      );
    }
    default:
      return null;
  }
}
