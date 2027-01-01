'use client';

import { cn } from '@levuche/kit';
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  BulletListIcon,
  CodeIcon,
  CopyIcon,
  DotsIcon,
  ExternalIcon,
  FolderIcon,
  GripIcon,
  LinkIcon,
  PagesIcon,
  PictureIcon,
  PlayIcon,
  PlusIcon,
  QuestionIcon,
  TextIcon,
  TrashIcon,
} from '@/components/app-icons';
import { Dialog } from '@/components/app-ui/dialog';
import { Menu } from '@/components/app-ui/menu';
import { Tip } from '@/components/app-ui/tooltip';
import type { Drop } from '@/lib/courses/builder/outline';
import {
  checkOne,
  type ListName,
  type PartKind,
} from '@/lib/courses/builder/lesson';
import type { Block, Problem, Question } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.lesson;

const ICONS: Record<PartKind, ReactNode> = {
  text: <TextIcon size={18} />,
  video: <PlayIcon size={18} />,
  audio: <PlayIcon size={18} />,
  pdf: <PagesIcon size={18} />,
  file: <FolderIcon size={18} />,
  picture: <PictureIcon size={18} />,
  checklist: <BulletListIcon size={18} />,
  question: <QuestionIcon size={18} />,
  link: <LinkIcon size={18} />,
  embed: <ExternalIcon size={18} />,
  code_text: <CodeIcon size={18} />,
  callout: <TextIcon size={18} />,
  item_ref: <LinkIcon size={18} />,
};
/** What the list offers; the rest stands in the text box, or came from elsewhere. */
export const ADDED = Object.keys(WORDS.hints) as (keyof typeof WORDS.hints)[];

/** What one card asks of its list. One object for all, so none redraws. */
export interface CardAsks {
  by: (id: string, by: 1 | -1) => void;
  copy: (id: string) => void;
  remove: (id: string) => void;
  grab: (id: string, event: PointerEvent<HTMLButtonElement>) => void;
  /** Right before this one. */
  addBefore: (id: string) => void;
}

/** One part or one question: its handle, its name, its menu, what's in it. */
export const Card = memo(function Card({
  list,
  one,
  n,
  name,
  canEdit,
  carried,
  drop,
  asks,
  draw,
}: {
  list: ListName;
  one: Block | Question;
  n: number;
  name: string;
  canEdit: boolean;
  carried: boolean;
  drop: Drop | null;
  asks: CardAsks;
  draw: (
    one: Block | Question,
    problems: readonly Problem[] | undefined
  ) => ReactNode;
}) {
  const read = one.type === 'unknown' ? null : checkOne(list, one);
  const unfinished = read?.state === 'unfinished';
  const key = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!event.altKey || !by || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    asks.by(one.id, by);
  };
  const title = `card-${one.id}`;
  return (
    <li
      data-item={one.id}
      data-card={one.type}
      data-state={read?.state}
      data-drop={drop ?? undefined}
      aria-labelledby={title}
      className={cn(
        'relative flex min-w-0 flex-col gap-2',
        carried && 'opacity-45',
        drop === 'before' &&
          'before:bg-lv-brand before:absolute before:inset-x-0 before:top-0 before:h-0.5',
        drop === 'after' &&
          'after:bg-lv-brand after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5'
      )}
    >
      {canEdit && n > 1 ? (
        <AddHere onClick={() => asks.addBefore(one.id)} />
      ) : null}
      <div className="border-lv-line bg-lv-surface rounded-app-lg flex min-w-0 flex-col gap-3 border p-3 sm:p-4">
        <div className="flex min-w-0 items-center gap-1">
          {canEdit ? (
            <Tip label={WORDS.handleHint}>
              <button
                type="button"
                data-handle
                aria-label={WORDS.handle(name)}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onKeyDown={key}
                onPointerDown={(event) => asks.grab(one.id, event)}
                className="text-lv-text-3 hover:text-lv-text rounded-app-sm focus-visible:outline-lv-focus -ms-1.5 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 focus-visible:outline-2 active:cursor-grabbing pointer-coarse:size-11"
              >
                <GripIcon size={16} />
              </button>
            </Tip>
          ) : null}
          <h3
            id={title}
            className="text-app-label text-lv-text-2 m-0 me-auto min-w-0 font-semibold"
          >
            {name}
          </h3>
          {canEdit ? (
            <Menu
              label={WORDS.more(name)}
              trigger={<DotsIcon />}
              iconOnly
              items={[
                { label: WORDS.up, onSelect: () => asks.by(one.id, -1) },
                { label: WORDS.down, onSelect: () => asks.by(one.id, 1) },
                {
                  label: WORDS.copy,
                  icon: <CopyIcon size={16} />,
                  onSelect: () => asks.copy(one.id),
                },
                {
                  label: WORDS.remove,
                  icon: <TrashIcon size={16} />,
                  destructive: true,
                  onSelect: () => asks.remove(one.id),
                },
              ]}
            />
          ) : null}
        </div>
        {draw(one, unfinished ? read.problems : undefined)}
        {unfinished ? (
          <p role="status" className="text-lv-danger m-0" data-not-saved>
            {WORDS.notSaved}
          </p>
        ) : null}
      </div>
    </li>
  );
});

/** Between two cards: there for a finger, the keyboard, and a near mouse. */
function AddHere({ onClick }: { onClick: () => void }) {
  return (
    <span className="flex h-7 items-center justify-center opacity-60 transition-opacity focus-within:opacity-100 hover:opacity-100 motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:opacity-100">
      <Tip label={WORDS.addHere}>
        <button
          type="button"
          aria-label={WORDS.addHere}
          data-add-here
          onClick={onClick}
          className="border-lv-line bg-lv-surface text-lv-text-2 hover:text-lv-text focus-visible:outline-lv-focus flex size-7 cursor-pointer items-center justify-center rounded-full border p-0 focus-visible:outline-2 pointer-coarse:size-11"
        >
          <PlusIcon size={16} />
        </button>
      </Tip>
    </span>
  );
}

/** What can go into a lesson, each with a line that says what it is. */
export function AddPart({
  ref,
  onPick,
}: {
  ref: React.RefObject<HTMLDialogElement | null>;
  onPick: (kind: PartKind) => void;
}) {
  return (
    <Dialog ref={ref} id="add-part" title={WORDS.addTo} wide>
      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
        {ADDED.map((kind) => (
          <li key={kind} className="flex">
            <button
              type="button"
              data-add-kind={kind}
              onClick={() => {
                ref.current?.close();
                onPick(kind);
              }}
              className="border-lv-line bg-lv-surface text-lv-text hover:border-lv-text-2 rounded-app-md focus-visible:outline-lv-focus flex min-h-14 w-full cursor-pointer items-center gap-3 border p-3 text-start focus-visible:outline-2"
            >
              <span aria-hidden className="text-lv-text-2 flex shrink-0">
                {ICONS[kind]}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{WORDS.parts[kind]}</span>
                <span className="text-lv-text-2 text-app-small block">
                  {WORDS.hints[kind]}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
