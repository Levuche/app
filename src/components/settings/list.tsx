'use client';

import type { SettingField } from '@levuche/ui';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  CopyIcon,
  TrashIcon,
} from '@/components/app-icons';
import { useSay } from '@/components/app-words';
import { buttonClasses } from '@/lib/button';
import { askedItem } from '@/lib/edit-paths';
import { listItemSummary, moveItem, openAfterMove } from '@/lib/list-summary';
import { SettingControl, SettingsFields } from '../settings-fields';
import { WhileOpen } from '../while-open';
import { AskedSetting } from './asked';
import { MoneyControl, MoneyFields } from './money';
import { describedBy, partIds, type ControlProps } from './parts';
import { Tip } from '@/components/app-ui/tooltip';

type ListField = Extract<SettingField, { type: 'list' }>;
type Values = Record<string, unknown>;

const tool = buttonClasses('quiet', 'min-h-app-control px-2.5');

/**
 * A list (links, accounts, questions, pictures), as one line per item
 * (#180): a drag handle, the item's title and a quiet second line, and a
 * chevron. Pressing the line opens that item's settings under it, and
 * closes the one open before; the open item has Up, Down, Duplicate and
 * Remove. Items move by dragging the handle too, and a status line says
 * where one went. Add opens the new item with its first box focused.
 * An item's settings are drawn only once it's open, so a long list stays
 * quick to type in; a part picked on the page opens its item (AskedSetting).
 * Items are native <details>; paths stay "links.0.label". Plain items
 * ("tags.2") are one box a line.
 */
export function ListControl({
  field,
  value,
  onChange,
  disabled,
  path,
}: ControlProps) {
  const id = useId();
  const list = field as ListField;
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const say = useSay();
  const itemLabel = list.itemLabel ?? say('Item');
  const named = itemLabel.toLowerCase();
  // Amounts of money, typed as people read them (#1280).
  const moneyFields = useContext(MoneyFields);
  const money =
    moneyFields && !list.fields && moneyFields.paths.includes(path)
      ? moneyFields
      : null;
  const help = money ? money.help : field.help;
  const full = list.max !== undefined && items.length >= list.max;
  const [open, setOpen] = useState<number | null>(null);
  // A part picked on the page opens the item its setting is in, in the same
  // drawing, so the editor finds the setting's box.
  const asked = useContext(AskedSetting);
  const [answered, setAnswered] = useState<typeof asked>(null);
  if (asked !== answered) {
    setAnswered(asked);
    const at = list.fields ? askedItem(path, asked?.path, items.length) : null;
    if (at !== null) setOpen(at);
  }
  const [said, setSaid] = useState('');
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // An item added or copied gets the keyboard once it's drawn.
  const focusNext = useRef<number | null>(null);
  useEffect(() => {
    const at = focusNext.current;
    if (at === null) return;
    focusNext.current = null;
    listRef.current
      ?.querySelector<HTMLElement>(
        `[data-list-item="${at}"] [data-item-fields] :is(input, textarea, select, button):not([data-help])`
      )
      ?.focus();
  });

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    onChange(moveItem(items, from, to));
    setOpen((was) => openAfterMove(was, from, to));
    setSaid(
      say('{name} moved to place {place} of {all}.', {
        name: `${itemLabel} ${from + 1}`,
        place: to + 1,
        all: items.length,
      })
    );
  };
  const remove = (i: number) => {
    onChange(items.filter((_, j) => j !== i));
    setOpen((was) =>
      was === null || was < i ? was : was === i ? null : was - 1
    );
    setSaid(say('{name} removed.', { name: `${itemLabel} ${i + 1}` }));
  };
  const add = (item: unknown, at: number) => {
    const next = [...items];
    next.splice(at, 0, item);
    onChange(next);
    setOpen(at);
    focusNext.current = at;
  };

  /** Which place the pointer is over, from the items' middles. */
  const placeAt = (y: number) => {
    const rows = [
      ...(listRef.current?.querySelectorAll<HTMLElement>(
        ':scope > [data-list-item] > details > summary'
      ) ?? []),
    ];
    const at = rows.findIndex((row) => {
      const box = row.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return at === -1 ? rows.length - 1 : at;
  };

  const blank = list.fields ? {} : '';
  return (
    // min-w-0: a fieldset is as wide as its widest line by default, so a
    // long item title would push the list past its panel (#293).
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      aria-describedby={describedBy(id, field)}
    >
      <legend className="mb-1.5 p-0 font-semibold">
        {field.label}
        {field.required ? (
          <span className="text-lv-text-2 font-normal"> {say('(needed)')}</span>
        ) : null}
      </legend>
      {help ? (
        <p id={partIds(id).help} className="text-lv-text-2 text-app-small m-0">
          {help}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="text-lv-text-2 text-app-small m-0">{say('None yet.')}</p>
      ) : null}
      <ol
        ref={listRef}
        className={`m-0 flex list-none flex-col p-0 ${list.fields ? 'border-lv-line rounded-app-md divide-lv-line divide-y-2 border empty:hidden' : 'gap-2'}`}
      >
        {items.map((item, i) => {
          const onItem = (next: unknown) =>
            onChange(items.map((old, j) => (j === i ? next : old)));
          if (!list.fields)
            return (
              <li key={i} className="flex items-end gap-1">
                <div data-setting={`${path}.${i}`} className="min-w-0 flex-1">
                  {money ? (
                    <MoneyControl
                      key={money.currency ?? ''}
                      label={`${itemLabel} ${i + 1}`}
                      value={item}
                      currency={money.currency}
                      problem={money.problem}
                      disabled={disabled}
                      onChange={onItem}
                    />
                  ) : (
                    <SettingControl
                      field={{
                        name: String(i),
                        label: `${itemLabel} ${i + 1}`,
                        type: list.of ?? 'text',
                      }}
                      value={item}
                      disabled={disabled}
                      path={`${path}.${i}`}
                      onChange={onItem}
                    />
                  )}
                </div>
                <Tip label={say('Remove')}>
                  <button
                    type="button"
                    className={tool}
                    disabled={disabled}
                    aria-label={say('Remove {name}', {
                      name: `${named} ${i + 1}`,
                    })}
                    onClick={() => remove(i)}
                  >
                    <TrashIcon size={18} />
                  </button>
                </Tip>
              </li>
            );
          const { title, detail } = listItemSummary(
            list.fields,
            item,
            `${itemLabel} ${i + 1}`
          );
          const isOpen = open === i;
          const dropHere =
            drag !== null && drag.to === i && drag.from !== i
              ? drag.from > i
                ? 'before:top-0'
                : 'before:bottom-0'
              : '';
          return (
            <li
              key={i}
              data-list-item={i}
              data-setting={`${path}.${i}`}
              className={`relative ${dropHere ? `before:bg-lv-primary before:absolute before:inset-x-0 before:z-10 before:h-1 ${dropHere}` : ''} ${drag?.from === i ? 'opacity-60' : ''}`}
            >
              <details
                open={isOpen}
                onToggle={(e) => {
                  // Opened by the browser itself, as before the script loads.
                  if (e.currentTarget.open && open !== i) setOpen(i);
                }}
              >
                <summary
                  className="hover:bg-lv-line-strong/10 flex min-h-14 cursor-pointer list-none items-center gap-2 py-1.5 pr-2 pl-1 transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden"
                  onClick={(e) => {
                    e.preventDefault();
                    setOpen(isOpen ? null : i);
                  }}
                >
                  {!disabled && items.length > 1 ? (
                    <Tip label={say('Drag to move')}>
                      <span
                        aria-hidden
                        data-drag-handle
                        className="text-lv-text-2 grid min-h-11 w-7 shrink-0 cursor-grab touch-none place-items-center active:cursor-grabbing"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDrag({ from: i, to: i });
                        }}
                        onPointerMove={(e) => {
                          if (drag?.from !== i) return;
                          const to = placeAt(e.clientY);
                          if (to !== drag.to) setDrag({ from: i, to });
                        }}
                        onPointerUp={() => {
                          if (drag?.from === i) move(i, drag.to);
                          setDrag(null);
                        }}
                        onPointerCancel={() => setDrag(null)}
                      >
                        <Grip />
                      </span>
                    </Tip>
                  ) : (
                    <span aria-hidden className="w-1 shrink-0" />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{title}</span>
                    {detail ? (
                      <span className="text-lv-text-2 text-app-small truncate">
                        {detail}
                      </span>
                    ) : null}
                  </span>
                  <ChevronDownIcon
                    size={18}
                    aria-hidden
                    className={`text-lv-text-2 shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
                  />
                </summary>
                <div className="flex flex-col gap-3 px-3 pt-1 pb-3">
                  <WhileOpen open={isOpen}>
                    <div data-item-fields>
                      <SettingsFields
                        fields={list.fields}
                        values={
                          typeof item === 'object' && item !== null
                            ? (item as Values)
                            : {}
                        }
                        disabled={disabled}
                        path={`${path}.${i}.`}
                        onChange={onItem}
                      />
                    </div>
                    {!disabled ? (
                      <div
                        role="group"
                        aria-label={`${itemLabel} ${i + 1}`}
                        className="flex flex-wrap gap-1"
                      >
                        <Tip label={say('Up')}>
                          <button
                            type="button"
                            className={tool}
                            disabled={i === 0}
                            aria-label={say('Move {name} up', {
                              name: `${named} ${i + 1}`,
                            })}
                            onClick={() => move(i, i - 1)}
                          >
                            <ArrowUpIcon size={18} />
                          </button>
                        </Tip>
                        <Tip label={say('Down')}>
                          <button
                            type="button"
                            className={tool}
                            disabled={i === items.length - 1}
                            aria-label={say('Move {name} down', {
                              name: `${named} ${i + 1}`,
                            })}
                            onClick={() => move(i, i + 1)}
                          >
                            <ArrowDownIcon size={18} />
                          </button>
                        </Tip>
                        <Tip label={say('Copy')}>
                          <button
                            type="button"
                            className={tool}
                            disabled={full}
                            aria-label={say('Copy {name}', {
                              name: `${named} ${i + 1}`,
                            })}
                            onClick={() => add(structuredClone(item), i + 1)}
                          >
                            <CopyIcon size={18} />
                          </button>
                        </Tip>
                        <button
                          type="button"
                          className={`${tool} ml-auto`}
                          aria-label={say('Remove {name}', {
                            name: `${named} ${i + 1}`,
                          })}
                          onClick={() => remove(i)}
                        >
                          <TrashIcon size={18} />
                          {say('Remove')}
                        </button>
                      </div>
                    ) : null}
                  </WhileOpen>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      <p role="status" data-list-said className="sr-only">
        {said}
      </p>
      <button
        type="button"
        className={buttonClasses('outline', 'self-start')}
        disabled={disabled || full}
        onClick={() =>
          list.fields ? add(blank, items.length) : onChange([...items, blank])
        }
      >
        {say('Add {name}', { name: named })}
      </button>
    </fieldset>
  );
}

/** Six dots: the handle an item is dragged by. */
function Grip() {
  return (
    <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor">
      {[3, 9, 15].flatMap((y) => [
        <circle key={`a${y}`} cx="3" cy={y} r="1.5" />,
        <circle key={`b${y}`} cx="9" cy={y} r="1.5" />,
      ])}
    </svg>
  );
}
