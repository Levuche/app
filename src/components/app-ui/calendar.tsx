'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '@levuche/kit';
import {
  addMonthsTo,
  clampDay,
  formatDay,
  formatMonth,
  isDay,
  monthGrid,
  monthOf,
  moveDay,
  pickInRange,
  rangePart,
  todayIn,
  weekdayNames,
  whyNot,
  type Day,
  type DayRange,
  type Month,
} from '@/lib/app-dates';
import { IconButton } from '@/components/icon-button';
import { Spinner } from './loading';
import { Tip } from './tooltip';

/*
 * A month calendar (app#993), on its own (the bookings view, #372) or
 * inside DateField and DateRangeField. One day or a range; earliest and
 * latest days and days that can't be picked, each with a reason; marked
 * days (bookings); one or two months; weeks from Monday. Keys as in the WAI
 * date picker: arrows a day or a week, Home and End the week's ends, Page
 * Up and Page Down a month (a year with Shift), Enter or Space picks.
 *
 * Six weeks a month always, so the box keeps one height. Picked is a fill,
 * today a ring, a day that can't be picked is struck through: never colour
 * alone. Screen readers hear each day's full date and what it is.
 */

export type CalendarMark = {
  /** How many things are on the day, as bookings. */
  count?: number;
  /** What a screen reader hears after the date, as "3 bookings". */
  label?: string;
};

type Common = {
  /** The calendar's name for screen readers. */
  label?: string;
  min?: Day;
  max?: Day;
  /** True, or a reason in words ("Fully booked"), for a day that can't be picked. */
  isDisabled?: (day: Day) => boolean | string;
  /** Days with something on them, drawn with a dot. */
  marks?: Record<Day, CalendarMark>;
  /** Two months side by side (DateRangeField on a computer). */
  months?: 1 | 2;
  /** 0 Sunday to 6 Saturday; Monday by default, as the app writes dates. */
  weekStartsOn?: number;
  /** Today, for tests and other time zones; the browser's today by default. */
  today?: Day;
  /** The month shown (first of two); leave out to let the calendar keep it. */
  month?: Month;
  defaultMonth?: Month;
  onMonthChange?: (month: Month) => void;
  /** The marks are still loading. */
  loading?: boolean;
  size?: 'sm' | 'md';
  /** Put focus on the picked day (or today) once drawn, as in a popover. */
  autoFocus?: boolean;
  /** Under the days, as Clear and Apply in a range. */
  footer?: ReactNode;
  className?: string;
};

type SingleProps = Common & {
  mode?: 'single';
  value?: Day | '';
  onSelect?: (day: Day) => void;
};

type RangeProps = Common & {
  mode: 'range';
  range?: DayRange;
  onRangeChange?: (range: DayRange) => void;
};

export type CalendarProps = SingleProps | RangeProps;

const Chevron = ({ back }: { back?: boolean }) => (
  <svg
    aria-hidden
    viewBox="0 0 16 16"
    className="size-4 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <path d={back ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
  </svg>
);

const firstPicked = (props: CalendarProps): Day | null => {
  if (props.mode === 'range') return props.range?.from ?? null;
  return isDay(props.value) ? props.value : null;
};

export function Calendar(props: CalendarProps) {
  const {
    label = 'Calendar',
    min,
    max,
    isDisabled,
    marks,
    months = 1,
    weekStartsOn = 1,
    loading = false,
    size = 'md',
    autoFocus = false,
    footer,
    className,
  } = props;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const today = props.today ?? todayIn();
  const start = clampDay(firstPicked(props) ?? today, min, max);

  const [ownMonth, setOwnMonth] = useState<Month>(
    props.defaultMonth ?? monthOf(start)
  );
  const shown = props.month ?? ownMonth;
  const [focus, setFocus] = useState<Day>(start);
  const [hover, setHover] = useState<Day | null>(null);
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null);
  const moveFocus = useRef(autoFocus);

  const visible = Array.from({ length: months }, (_, i) =>
    addMonthsTo(shown, i)
  );
  const lastShown = visible[visible.length - 1];
  const inView = (day: Day) =>
    monthOf(day) >= shown && monthOf(day) <= lastShown;
  // The one day the Tab key lands on: the focused day while it's in view,
  // else the first day of the month that can be picked.
  const tabbable = inView(focus)
    ? focus
    : (monthGrid(shown, weekStartsOn)
        .flat()
        .find((day) => day && !whyNot(day, { min, max, isDisabled })) ??
      `${shown}-01`);

  const showMonth = (month: Month) => {
    setDirection(month > shown ? 'next' : 'prev');
    setOwnMonth(month);
    props.onMonthChange?.(month);
  };

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    root.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${tabbable}"]`)
      ?.focus();
  }, [tabbable]);

  const goTo = (day: Day) => {
    const next = clampDay(day, min, max);
    moveFocus.current = true;
    setFocus(next);
    if (monthOf(next) < shown) showMonth(monthOf(next));
    else if (monthOf(next) > lastShown)
      showMonth(addMonthsTo(monthOf(next), 1 - months));
    else
      root.current
        ?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)
        ?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).dataset.day;
    if (!from) return;
    const next = moveDay(from, event.key, event.shiftKey, weekStartsOn);
    if (!next) return;
    event.preventDefault();
    goTo(next);
  };

  const pick = (day: Day) => {
    setFocus(day);
    if (props.mode === 'range') {
      const range = pickInRange(props.range ?? {}, day);
      props.onRangeChange?.(range);
      if (range.to) setHover(null);
    } else props.onSelect?.(day);
  };

  const prevMonth = addMonthsTo(shown, -1);
  const nextMonth = addMonthsTo(shown, 1);
  const canPrev = !min || monthOf(min) <= prevMonth;
  const canNext = !max || monthOf(max) >= addMonthsTo(lastShown, 1);
  const names = weekdayNames(weekStartsOn);
  const range = props.mode === 'range' ? (props.range ?? {}) : null;
  const picking = Boolean(range?.from && !range.to);
  const cell =
    size === 'sm'
      ? 'h-8 pointer-coarse:h-11 text-app-small'
      : 'h-9 pointer-coarse:h-11 text-app-body';

  return (
    <div
      ref={root}
      role="group"
      aria-label={label}
      data-calendar
      data-mode={props.mode ?? 'single'}
      onKeyDown={onKeyDown}
      className={cn('font-app text-lv-text grid gap-3', className)}
    >
      {/* Two months sit side by side where they fit, else one under the other. */}
      <div className="flex flex-wrap items-start gap-6">
        {visible.map((month, index) => {
          const headingId = `${id}-${month}`;
          return (
            <div
              key={month}
              className={cn(
                'grid min-w-0 content-start gap-2',
                size === 'sm' ? 'w-60' : 'w-70',
                'max-w-full pointer-coarse:w-[min(100%,20.5rem)]'
              )}
            >
              <div className="flex h-8 items-center justify-between gap-2 pointer-coarse:h-11">
                {index === 0 ? (
                  <IconButton
                    label={`Show ${formatMonth(prevMonth)}`}
                    tip="Previous month"
                    icon={<Chevron back />}
                    disabled={!canPrev}
                    data-calendar-prev
                    onClick={() => showMonth(prevMonth)}
                  />
                ) : (
                  <span aria-hidden className="w-app-control" />
                )}
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    id={headingId}
                    aria-live="polite"
                    className="text-app-body-strong text-lv-text truncate"
                    data-calendar-month
                  >
                    {formatMonth(month)}
                  </span>
                  {loading && index === 0 ? <Spinner label="Loading" /> : null}
                </span>
                {index === months - 1 ? (
                  <IconButton
                    label={`Show ${formatMonth(addMonthsTo(lastShown, 1))}`}
                    tip="Next month"
                    icon={<Chevron />}
                    disabled={!canNext}
                    data-calendar-next
                    onClick={() => showMonth(nextMonth)}
                  />
                ) : (
                  <span aria-hidden className="w-app-control" />
                )}
              </div>
              <table
                aria-labelledby={headingId}
                aria-busy={loading || undefined}
                className="w-full table-fixed border-collapse"
              >
                <thead>
                  <tr>
                    {names.map((name) => (
                      <th
                        key={name.long}
                        scope="col"
                        className="text-app-small text-lv-text-3 h-7 p-0 text-center font-medium"
                      >
                        <span aria-hidden>{name.short}</span>
                        <span className="sr-only">{name.long}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody
                  key={month}
                  data-dir={direction ?? undefined}
                  className="ease-app-out transition-[opacity,translate] duration-(--lv-duration-base) motion-reduce:transition-none data-[dir=next]:starting:translate-x-2 data-[dir=next]:starting:opacity-0 data-[dir=prev]:starting:-translate-x-2 data-[dir=prev]:starting:opacity-0"
                >
                  {monthGrid(month, weekStartsOn).map((week, w) => (
                    <tr key={w}>
                      {week.map((day, d) => {
                        if (!day)
                          return <td key={d} aria-hidden className={cell} />;
                        const why = whyNot(day, { min, max, isDisabled });
                        const part = range
                          ? rangePart(day, range, picking ? hover : null)
                          : null;
                        const picked = range
                          ? part === 'start' ||
                            part === 'end' ||
                            part === 'both'
                          : props.mode !== 'range' && props.value === day;
                        const isToday = day === today;
                        const mark = marks?.[day];
                        const words = [
                          formatDay(day, 'long'),
                          isToday && 'today',
                          part === 'start' && 'start of range',
                          part === 'end' && 'end of range',
                          mark && !loading
                            ? (mark.label ??
                              (mark.count ? `${mark.count} on this day` : null))
                            : null,
                          why,
                        ]
                          .filter(Boolean)
                          .join(', ');
                        const button = (
                          <button
                            type="button"
                            data-day={day}
                            tabIndex={day === tabbable ? 0 : -1}
                            aria-label={words}
                            aria-pressed={picked}
                            aria-current={isToday ? 'date' : undefined}
                            aria-disabled={why ? true : undefined}
                            onClick={() => (why ? undefined : pick(day))}
                            onFocus={() => setFocus(day)}
                            onPointerEnter={() => picking && setHover(day)}
                            className={cn(
                              'rounded-app-md relative flex w-full cursor-pointer flex-col items-center justify-center border-0 bg-transparent tabular-nums transition-colors duration-(--lv-duration-fast) select-none motion-reduce:transition-none',
                              'focus-visible:outline-lv-focus focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1',
                              cell,
                              picked
                                ? 'bg-lv-primary text-lv-on-primary hover:bg-lv-primary-hover'
                                : part === 'middle'
                                  ? 'text-lv-on-brand-soft hover:bg-lv-surface-3 rounded-none'
                                  : 'text-lv-text hover:bg-lv-surface-2 active:bg-lv-surface-3',
                              isToday &&
                                !picked &&
                                'ring-lv-line-strong ring-1 ring-inset',
                              why &&
                                'text-lv-text-3 decoration-lv-text-3 cursor-not-allowed line-through hover:bg-transparent'
                            )}
                          >
                            <span aria-hidden>{Number(day.slice(8))}</span>
                            {mark && !loading ? (
                              <span
                                aria-hidden
                                data-calendar-mark
                                className={cn(
                                  'absolute bottom-1 size-1 rounded-full',
                                  picked
                                    ? 'bg-lv-on-primary'
                                    : 'bg-lv-accent-strong'
                                )}
                              />
                            ) : null}
                          </button>
                        );
                        return (
                          <td
                            key={d}
                            data-range={part ?? undefined}
                            className={cn(
                              'p-0',
                              part === 'middle' && 'bg-lv-brand-soft',
                              part === 'start' &&
                                'bg-[linear-gradient(to_right,transparent_50%,var(--color-lv-brand-soft)_50%)]',
                              part === 'end' &&
                                'bg-[linear-gradient(to_left,transparent_50%,var(--color-lv-brand-soft)_50%)]'
                            )}
                          >
                            {why && typeof isDisabled?.(day) === 'string' ? (
                              <Tip label={why}>{button}</Tip>
                            ) : (
                              button
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {footer}
    </div>
  );
}
