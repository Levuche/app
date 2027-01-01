'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Switch } from '@/components/app-ui/choice';
import { Dialog } from '@/components/app-ui/dialog';
import { TextField } from '@/components/app-ui/field';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { ruleWords } from '@/lib/courses/builder/say';
import { placesOf } from '@/lib/courses/opens';
import type { ItemRules } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { OpensRules } from './opens-rules';

const WORDS = COURSE_WORDS.settings;

/**
 * What a lesson or a section says about itself, each change saved at once.
 * Shared by the outline's sheet and the schedule's.
 */
export function RuleSettings({
  item,
  items,
  timezone,
  onChange,
  only,
}: {
  item: OutlineItem;
  items: readonly OutlineItem[];
  timezone: string;
  onChange: (rules: ItemRules) => void;
  /** `opens`: only when it opens, for the schedule. */
  only?: 'opens';
}) {
  const { rules, kind } = item;
  const section = kind === 'section';
  const places = placesOf(items);
  const around = places
    .line(item.id)
    .slice(1)
    .filter((one) => one.rules.availability.some((rule) => rule.t !== 'now'));
  const free = places.line(item.id).some((one) => one.rules.preview);
  const titleOf = (id: string) => places.get(id)?.title;
  const set = (patch: Partial<ItemRules>) => onChange({ ...rules, ...patch });
  /** Words are saved when they're left, not at every key. */
  const text = (
    name: 'label' | 'teacher',
    label: string,
    hint: string,
    most: number
  ) => (
    <TextField
      key={`${item.id}-${name}-${rules[name] ?? ''}`}
      label={label}
      hint={hint}
      optional
      defaultValue={rules[name] ?? ''}
      maxLength={most}
      onBlur={(event) =>
        set({ [name]: event.target.value.trim() || undefined })
      }
    />
  );
  return (
    <div className="flex min-w-0 flex-col gap-5" data-item-settings={item.id}>
      <OpensRules
        key={item.id}
        self={item.id}
        items={items}
        value={rules.availability}
        onChange={(availability) => set({ availability })}
      />
      {around.length ? (
        <div className="text-lv-text-2 flex flex-col gap-1">
          <p className="m-0">
            {WORDS.byParent(around.map((one) => `“${one.title}”`).join(', '))}
          </p>
          <ul className="m-0 ps-5">
            {around.flatMap((one) =>
              one.rules.availability
                .filter((rule) => rule.t !== 'now')
                .map((rule, i) => (
                  <li key={`${one.id}-${i}`}>
                    {ruleWords(rule, titleOf, timezone)}
                  </li>
                ))
            )}
          </ul>
        </div>
      ) : null}
      {free ? <p className="text-lv-text-2 m-0">{WORDS.freeNow}</p> : null}
      {only === 'opens' ? null : (
        <>
          <Switch
            label={section ? WORDS.countsSection : WORDS.counts}
            hint={WORDS.countsHint}
            checked={rules.required}
            onChange={(event) => set({ required: event.target.checked })}
            data-setting="required"
          />
          <Switch
            label={section ? WORDS.previewSection : WORDS.preview}
            hint={WORDS.previewHint}
            checked={rules.preview}
            onChange={(event) => set({ preview: event.target.checked })}
            data-setting="preview"
          />
          {text('label', WORDS.label, WORDS.labelHint, 40)}
          {text('teacher', WORDS.teacher, WORDS.teacherHint, 80)}
          <TextField
            key={`${item.id}-day-${rules.suggested_day ?? ''}`}
            label={WORDS.day}
            hint={WORDS.dayHint}
            optional
            type="number"
            inputMode="numeric"
            min={1}
            max={3650}
            defaultValue={rules.suggested_day ?? ''}
            onBlur={(event) => {
              const day = Number(event.target.value);
              set({
                suggested_day:
                  Number.isSafeInteger(day) && day >= 1 && day <= 3650
                    ? day
                    : undefined,
              });
            }}
          />
        </>
      )}
    </div>
  );
}

/** The settings of one, at the side of the list it's in. */
export function ItemSettings({
  item,
  items,
  timezone,
  only,
  onChange,
  onClose,
}: {
  item: OutlineItem | null;
  items: readonly OutlineItem[];
  timezone: string;
  only?: 'opens';
  onChange: (id: string, rules: ItemRules) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // It keeps its words while it closes.
  const [last, setLast] = useState(item);
  if (item && item !== last) setLast(item);
  const open = item !== null;
  useEffect(() => {
    const el = dialog.current;
    if (open && !el?.open) el?.showModal();
    if (!open && el?.open) el.close();
  }, [open]);
  return (
    <Dialog
      ref={dialog}
      id="item-settings"
      title={
        only === 'opens'
          ? COURSE_WORDS.schedule.change(last?.title ?? '')
          : WORDS.title(last?.title ?? '')
      }
      detail
      onClose={onClose}
    >
      {last ? (
        <>
          <RuleSettings
            item={last}
            items={items}
            timezone={timezone}
            only={only}
            onChange={(rules) => onChange(last.id, rules)}
          />
          <div className="flex justify-end">
            <Button look="primary" onClick={() => dialog.current?.close()}>
              {WORDS.done}
            </Button>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}
