'use client';

import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useEffect,
  useRef,
} from 'react';
import Link from 'next/link';
import { cn } from '@levuche/kit';
import {
  CheckIcon,
  ChevronDownIcon,
  DotsIcon,
  FolderIcon,
  GripIcon,
  PlayIcon,
  PlusIcon,
  QuestionIcon,
} from '@/components/app-icons';
import { StatusChip } from '@/components/app-ui/status';
import { Tip } from '@/components/app-ui/tooltip';
import { IconButton } from '@/components/icon-button';
import type { Drop } from '@/lib/courses/builder/outline';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { buttonClasses } from '@/lib/button';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.outline;

export const KIND_ICONS: Record<OutlineItem['kind'], React.ReactNode> = {
  section: <FolderIcon size={18} />,
  lesson: <PlayIcon size={18} />,
  quiz: <QuestionIcon size={18} />,
  assignment: <CheckIcon size={18} />,
  unknown: <QuestionIcon size={18} />,
};

/** What a row asks of the list. One object for all rows, so none redraws. */
export interface RowAsks {
  rename: (id: string) => void;
  named: (id: string, title: string | null) => void;
  fold: (id: string) => void;
  menu: (id: string, button: HTMLButtonElement) => void;
  key: (id: string, event: KeyboardEvent) => void;
  grab: (id: string, event: PointerEvent<HTMLButtonElement>) => void;
  addIn: (id: string) => void;
}

/**
 * One line of the outline: its handle, its name and what is special about
 * it. Drawn again only when something about it changes, and skipped by the
 * browser while it's off the screen, so a thousand lines scroll as ten.
 */
export const OutlineRow = memo(function OutlineRow({
  name,
  item,
  level,
  steps,
  open,
  canEdit,
  naming,
  drop,
  carried,
  timed,
  href,
  asks,
}: {
  /** What stays the same while a new line gets its id. */
  name: string;
  item: OutlineItem;
  level: number;
  steps: number;
  open: boolean;
  canEdit: boolean;
  naming: boolean;
  drop: Drop | null;
  carried: boolean;
  /** It opens later than the course does. */
  timed: boolean;
  /** Its own screen; none for a section, or a line that isn't saved yet. */
  href: string | null;
  asks: RowAsks;
}) {
  const { id, title, kind, rules } = item;
  const section = kind === 'section';
  return (
    <li
      data-item={id}
      data-row={name}
      data-kind={kind}
      data-level={level}
      data-drop={drop ?? undefined}
      onKeyDown={(event) => asks.key(id, event)}
      style={{ marginInlineStart: `${(level - 1) * 1.25}rem` }}
      className={cn(
        'border-lv-line relative flex min-w-0 items-center gap-1 border-b py-0.5 [contain-intrinsic-size:auto_41px] [content-visibility:auto] last:border-b-0 pointer-coarse:[contain-intrinsic-size:auto_49px]',
        section && 'bg-lv-surface-2/60',
        carried && 'opacity-45',
        drop === 'inside' && 'outline-lv-brand outline-2 -outline-offset-2',
        drop === 'before' &&
          'before:bg-lv-brand before:absolute before:inset-x-0 before:-top-px before:h-0.5',
        drop === 'after' &&
          'after:bg-lv-brand after:absolute after:inset-x-0 after:-bottom-px after:h-0.5'
      )}
    >
      {canEdit ? (
        <Tip label={WORDS.handleHint}>
          <button
            type="button"
            data-handle
            aria-label={WORDS.handle(title)}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
            onPointerDown={(event) => asks.grab(id, event)}
            className="text-lv-text-3 hover:text-lv-text rounded-app-sm focus-visible:outline-lv-focus flex size-7 shrink-0 cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 focus-visible:outline-2 active:cursor-grabbing pointer-coarse:size-11"
          >
            <GripIcon size={16} />
          </button>
        </Tip>
      ) : null}
      {section ? (
        <IconButton
          label={open ? WORDS.fold(title) : WORDS.unfold(title)}
          aria-expanded={open}
          onClick={() => asks.fold(id)}
          icon={
            <ChevronDownIcon
              size={16}
              className={cn(
                'transition-transform motion-reduce:transition-none',
                !open && '-rotate-90 rtl:rotate-90'
              )}
            />
          }
        />
      ) : (
        <span aria-hidden className="text-lv-text-3 flex shrink-0 px-1.5">
          {KIND_ICONS[kind]}
        </span>
      )}
      {naming ? (
        <NameBox title={title} onDone={(name) => asks.named(id, name)} />
      ) : (
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
          {canEdit ? (
            <button
              type="button"
              data-title
              onClick={() => asks.rename(id)}
              className={cn(
                'text-lv-text rounded-app-sm focus-visible:outline-lv-focus min-h-7 max-w-full cursor-text border-0 bg-transparent p-0 text-start break-words focus-visible:outline-2 pointer-coarse:min-h-11',
                section && 'font-semibold'
              )}
            >
              {kind === 'lesson' || section ? null : (
                <span className="sr-only">
                  {COURSE_WORDS.itemKinds[kind]}:{' '}
                </span>
              )}
              {title}
            </button>
          ) : (
            <span
              className={cn(
                'min-w-0 py-1.5 break-words',
                section && 'font-semibold'
              )}
            >
              {kind === 'lesson' || section ? null : (
                <span className="sr-only">
                  {COURSE_WORDS.itemKinds[kind]}:{' '}
                </span>
              )}
              {href ? (
                <Link
                  href={href}
                  data-open-lesson
                  className="text-lv-text inline-flex min-h-6 items-center pointer-coarse:min-h-11"
                >
                  {title}
                </Link>
              ) : (
                title
              )}
            </span>
          )}
          {rules.label ? <StatusChip>{rules.label}</StatusChip> : null}
          {rules.preview ? (
            <StatusChip tone="ok">{WORDS.chips.preview}</StatusChip>
          ) : null}
          {rules.required ? null : (
            <StatusChip>{WORDS.chips.optional}</StatusChip>
          )}
          {timed ? (
            <StatusChip tone="info">{WORDS.chips.timed}</StatusChip>
          ) : null}
          {section ? (
            <span className="text-lv-text-3 text-app-small">
              {COURSE_WORDS.list.count(steps)}
            </span>
          ) : null}
        </span>
      )}
      {canEdit && !naming ? (
        <span className="flex shrink-0 items-center">
          {section ? (
            <IconButton
              label={WORDS.add.here(title)}
              icon={<PlusIcon size={16} />}
              onClick={() => asks.addIn(id)}
              data-add-in
            />
          ) : href ? (
            <Link
              href={href}
              data-open-lesson
              aria-label={WORDS.openOne(title)}
              className={buttonClasses('quiet', undefined, 'sm')}
            >
              {WORDS.openTip}
            </Link>
          ) : null}
          <IconButton
            label={WORDS.more(title)}
            aria-haspopup="menu"
            icon={<DotsIcon size={16} />}
            onClick={(event) => asks.menu(id, event.currentTarget)}
            data-row-menu
          />
        </span>
      ) : null}
    </li>
  );
});

/** The name in its place: Enter or leaving it saves, Escape doesn't. */
function NameBox({
  title,
  onDone,
}: {
  title: string;
  onDone: (title: string | null) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    box.current?.focus();
    box.current?.select();
  }, []);
  const end = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      ref={box}
      data-rename
      aria-label={WORDS.renameLabel(title)}
      defaultValue={title}
      maxLength={150}
      dir="auto"
      onBlur={(event) => end(event.currentTarget.value)}
      onKeyDown={(event) => {
        // Arrows move in the words here, never the lesson.
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          end(event.currentTarget.value);
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          end(null);
        }
      }}
      className="border-lv-focus bg-lv-surface text-lv-text rounded-app-sm outline-lv-focus pointer-fine:text-app-body h-8 min-w-0 flex-1 border px-2 text-base outline-1 pointer-coarse:h-11"
    />
  );
}
