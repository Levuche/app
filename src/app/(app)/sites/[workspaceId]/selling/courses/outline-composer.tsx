'use client';

import { type RefObject, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { fieldBox } from '@/components/app-ui/field';
import { SegmentedControl } from '@/components/app-ui/tabs';
import { cn } from '@levuche/kit';
import type { ItemKind } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.outline.add;
const KINDS: ItemKind[] = ['lesson', 'section', 'quiz', 'assignment'];

/**
 * One box to write lesson after lesson in: Enter adds a name and leaves the
 * box ready for the next, so a whole outline is typed without the mouse.
 */
export function Composer({
  box,
  kind,
  into,
  onKind,
  onAdd,
  onDone,
}: {
  box: RefObject<HTMLInputElement | null>;
  kind: ItemKind;
  /** The section it adds to, by name; null for the end of the course. */
  into: string | null;
  onKind: (kind: ItemKind) => void;
  onAdd: (title: string) => boolean;
  onDone: () => void;
}) {
  const [title, setTitle] = useState('');
  return (
    <form
      data-composer
      className="border-lv-line bg-lv-surface rounded-app-lg flex min-w-0 flex-col gap-3 border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() && onAdd(title.trim())) setTitle('');
        box.current?.focus();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label={WORDS.kind}
          options={KINDS.map((value) => ({
            value,
            label: COURSE_WORDS.itemKinds[value],
          }))}
          value={kind}
          onChange={(next) => {
            onKind(next);
            box.current?.focus();
          }}
          className="max-w-full flex-wrap"
        />
        <span className="text-lv-text-2 text-app-small min-w-0 break-words">
          {into === null ? WORDS.atEnd : WORDS.into(into)}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">
        <input
          ref={box}
          aria-label={WORDS.label}
          aria-describedby="composer-hint"
          placeholder={WORDS.label}
          value={title}
          maxLength={150}
          dir="auto"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onDone();
            }
          }}
          className={cn(fieldBox, 'min-w-0 flex-1 basis-48')}
        />
        <Button type="submit" look="primary" disabled={!title.trim()}>
          {WORDS.go}
        </Button>
        <Button type="button" look="ghost" onClick={onDone}>
          {WORDS.done}
        </Button>
      </div>
      <p id="composer-hint" className="text-lv-text-3 text-app-small m-0">
        {WORDS.hint}
      </p>
    </form>
  );
}
