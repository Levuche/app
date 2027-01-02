'use client';

import {
  type DragEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ClockIcon,
  CopyIcon,
  DotsIcon,
  FolderIcon,
  GearIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TextIcon,
  TrashIcon,
  UndoIcon,
} from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { EmptyState } from '@/components/app-ui/empty-state';
import { fieldBox } from '@/components/app-ui/field';
import { MenuBox, Menu, type MenuItem } from '@/components/app-ui/menu';
import { SaveSlot, SaveStatus } from '@/components/app-ui/save-status';
import { useToast } from '@/components/app-ui/toast';
import { Tip } from '@/components/app-ui/tooltip';
import { cn } from '@levuche/kit';
import { type Dropped, filesDropped } from '@/lib/courses/builder/dropped';
import {
  besides,
  movesOf,
  type Place,
  rowsOf,
  sectionsFor,
} from '@/lib/courses/builder/outline';
import type { Details } from '@/lib/courses/builder/actions';
import { lessonPath } from '@/lib/courses/builder/paths';
import type { Draft } from '@/lib/courses/builder/outline-queue';
import { placesOf } from '@/lib/courses/opens';
import type { CourseRules, ItemKind } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { saveCourse } from './actions';
import { type Bring, BringLessons, type Brought } from './bring-lessons';
import { ItemSettings } from './item-settings';
import { Composer } from './outline-composer';
import { OutlineRow, type RowAsks } from './outline-row';
import { LevelNames, MoveTo, RemovedLessons } from './outline-sheets';
import { type LessonFile, useUploads } from './uploads';
import { useOutline } from './use-outline';
import { useRowDrag } from './use-row-drag';

const WORDS = COURSE_WORDS.outline;
/** From here on, finding a lesson by its name is worth a box. */
const FIND_FROM = 20;

const KEYS: Record<string, 'up' | 'down' | 'in' | 'out'> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'in',
  ArrowLeft: 'out',
};

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * A course's lessons in order (docs/COURSES.md, "The builder"): sections up
 * to three levels, named and moved in place. Every change shows at once and
 * is saved by itself; Undo takes back the last ones.
 */
export function OutlineEditor({
  workspaceId,
  courseId,
  draft,
  timezone,
  language,
  rules,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  draft: Draft;
  timezone: string;
  language: string;
  rules: CourseRules;
  canEdit: boolean;
}) {
  const toast = useToast();
  const uploads = useUploads();
  const outline = useOutline({ workspaceId, courseId, draft });
  const { items, keyOf, ops, undoes } = outline;
  const [folded, setFolded] = useState<ReadonlySet<string>>(() =>
    foldedAtFirst(draft.items)
  );
  const [naming, setNaming] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [composer, setComposer] = useState<{
    parent: string | null;
    kind: ItemKind;
  } | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [bring, setBring] = useState<Bring | null>(null);
  const [dropped, setDropped] = useState<Dropped[] | null>(null);
  const [filesOver, setFilesOver] = useState(false);
  const [removedOpen, setRemovedOpen] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [levels, setLevels] = useState(rules);
  const [said, setSaid] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLElement | null>(null);
  /** A row to put the cursor back on, once the list is drawn again. */
  const focus = useRef<{ key: string; part: string } | null>(null);

  useEffect(() => {
    const wanted = focus.current;
    if (!wanted) return;
    const row = list.current?.querySelector<HTMLElement>(
      `[data-row="${CSS.escape(wanted.key)}"]`
    );
    if (!row) return;
    focus.current = null;
    row.querySelector<HTMLElement>(wanted.part)?.focus();
  });

  const titleOf = useCallback(
    (id: string) => ops.items().find((one) => one.id === id)?.title ?? '',
    [ops]
  );

  /** Moves, says where it is now, and keeps the cursor on it. */
  const move = useCallback(
    (id: string, to: Place | null) => {
      const title = titleOf(id);
      if (!to || !ops.move(id, to)) {
        setSaid(WORDS.cantMove);
        return;
      }
      if (to.parent !== null)
        setFolded((was) => {
          if (!was.has(to.parent!)) return was;
          const next = new Set(was);
          next.delete(to.parent!);
          return next;
        });
      focus.current = { key: ops.keyOf(id), part: '[data-handle]' };
      const row = ops
        .items()
        .filter((one) => one.parent === to.parent && one.id !== id);
      const at = to.after ? row.findIndex((one) => one.id === to.after) + 2 : 1;
      setSaid(
        WORDS.movedTo(
          title,
          at,
          row.length + 1,
          to.parent && titleOf(to.parent)
        )
      );
    },
    [ops, titleOf]
  );

  const { dragged, grab } = useRowDrag({
    list,
    items: () => ops.items(),
    onDrop: move,
  });

  /** Opens the box for the next lesson, in the section with this key. */
  const openComposer = useCallback(
    (parent: string | null, kind: ItemKind) => {
      setComposer({ parent, kind });
      if (parent !== null)
        setFolded(
          (was) => new Set([...was].filter((one) => ops.keyOf(one) !== parent))
        );
      requestAnimationFrame(() => box.current?.focus());
    },
    [ops]
  );

  const asks = useMemo<RowAsks>(
    () => ({
      rename: setNaming,
      named: (id, title) => {
        setNaming(null);
        focus.current = {
          key: ops.keyOf(id),
          part: '[data-title]',
        };
        if (title?.trim()) ops.edit(id, { title: title.trim() });
      },
      fold: (id) =>
        setFolded((was) => {
          const next = new Set(was);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      menu: (id, button) => {
        menuButton.current = button;
        setMenuFor(id);
        // Its items are drawn first, then it opens.
        requestAnimationFrame(() => menu.current?.showPopover());
      },
      key: (id, event: KeyboardEvent) => {
        if (event.key === 'F2') {
          event.preventDefault();
          setNaming(id);
          return;
        }
        const way = KEYS[event.key];
        if (!event.altKey || !way || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        move(id, movesOf(ops.items(), id)[way]);
      },
      grab,
      addIn: (id) => openComposer(ops.keyOf(id), 'lesson'),
    }),
    // `grab` only reads what is newest when it's pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [move, openComposer, ops]
  );

  const undo = useCallback(() => {
    if (ops.undo()) setSaid(WORDS.undone);
  }, [ops]);
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'z' ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        (event.target as HTMLElement | null)?.closest(
          'input, textarea, select, dialog, [contenteditable=true]'
        )
      )
        return;
      event.preventDefault();
      undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [canEdit, undo]);

  const wanted = plain(find.trim());
  const rows = useMemo(() => {
    if (!wanted) return rowsOf(items, folded);
    // What was found, and the sections it stands in.
    const places = placesOf(items);
    const shown = new Set(
      items
        .filter((one) => plain(one.title).includes(wanted))
        .flatMap((one) => places.line(one.id).map((up) => up.id))
    );
    return rowsOf(
      items.filter((one) => shown.has(one.id)),
      new Set()
    );
  }, [items, folded, wanted]);

  const sections = items.filter((one) => one.kind === 'section');
  const steps = items.length - sections.length;
  const chosen = items.find((one) => one.id === menuFor);
  const into = items.find(
    (one) => composer && keyOf(one.id) === composer.parent
  );
  const place = (kind: ItemKind): Place => {
    if (!into) return besides(items, null, kind);
    // A section in a section, where there's room for one more level.
    const last = placesOf(items).inside(into.id).at(-1)?.id ?? null;
    return { parent: into.id, after: last };
  };

  const add = (title: string): boolean => {
    if (!composer) return false;
    const names = ops.add(
      [{ kind: composer.kind, title }],
      place(composer.kind)
    );
    if (!names) return false;
    setSaid(WORDS.added(title));
    // What was just named a section is where the next lessons go.
    if (composer.kind === 'section' && placesFor(items, into?.id ?? null) < 2)
      setComposer({ parent: names[0], kind: 'lesson' });
    return true;
  };

  const addMany = ({ trees, to, lines }: Brought) => {
    const count = lines.filter((line) => !line.section).length;
    ops.add(trees, to, (ids) => {
      toast.show(COURSE_WORDS.bring.added(count));
      const files = lines.flatMap((line, i): LessonFile[] =>
        line.files.map(({ file, kind }, n) => ({
          courseId,
          itemId: ids[i],
          kind,
          language,
          file,
          ...(n === 0 && line.captions.length
            ? { captions: line.captions }
            : {}),
        }))
      );
      if (files.length) uploads.add(files);
    });
  };

  const menuItems: MenuItem[] = (() => {
    if (!chosen) return [];
    const { id, title } = chosen;
    const moves = movesOf(items, id);
    const ways = (
      [
        [WORDS.up, moves.up],
        [WORDS.down, moves.down],
        [WORDS.into, moves.in],
        [WORDS.out, moves.out],
      ] as const
    ).flatMap(([label, to]): MenuItem[] =>
      to ? [{ label, onSelect: () => move(id, to) }] : []
    );
    return [
      {
        label: WORDS.rename,
        icon: <PencilIcon size={16} />,
        onSelect: () => setNaming(id),
      },
      {
        label: WORDS.settings,
        icon: <GearIcon size={16} />,
        onSelect: () => setSettings(id),
      },
      ...(chosen.kind === 'section'
        ? [
            {
              label: WORDS.add.here(title),
              icon: <PlusIcon size={16} />,
              onSelect: () => openComposer(keyOf(id), 'lesson'),
            },
          ]
        : []),
      {
        label: WORDS.copy,
        icon: <CopyIcon size={16} />,
        onSelect: () => {
          ops.copy(id, (copy) => {
            focus.current = { key: copy, part: '[data-title]' };
            toast.show(WORDS.copied);
          });
        },
      },
      ...ways,
      ...(sectionsFor(items, id).length
        ? [{ label: WORDS.moveTo, onSelect: () => setMoving(id) }]
        : []),
      {
        label: WORDS.remove,
        icon: <TrashIcon size={16} />,
        destructive: true,
        onSelect: () => {
          ops.remove(id);
        },
      },
    ];
  })();

  const saveLevels = async (names: string[]) => {
    const next = { ...levels, names };
    const answer = await saveCourse(
      workspaceId,
      courseId,
      { rules: next },
      { rules: levels }
    ).catch(() => null);
    if (answer?.ok) {
      setLevels(answer.details.rules);
      toast.show(COURSE_WORDS.saved);
      return;
    }
    if (answer && 'details' in answer)
      setLevels((answer.details as Details).rules);
    toast.show(answer?.message ?? COURSE_WORDS.refused['try-again'], {
      tone: 'err',
    });
  };

  const hasFiles = (event: DragEvent) =>
    event.dataTransfer.types.includes('Files');
  const status = { state: outline.state };

  return (
    <div
      data-outline
      data-outline-state={outline.state}
      className={cn(
        'flex min-w-0 flex-col gap-4',
        filesOver && 'outline-lv-brand rounded-app-lg outline-2 outline-dashed'
      )}
      onDragOver={
        canEdit
          ? (event) => {
              if (!hasFiles(event)) return;
              event.preventDefault();
              setFilesOver(true);
            }
          : undefined
      }
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFilesOver(false);
      }}
      onDrop={
        canEdit
          ? (event) => {
              if (!hasFiles(event)) return;
              event.preventDefault();
              setFilesOver(false);
              void filesDropped(event.dataTransfer).then((files) => {
                setDropped(files);
                setBring('files');
              });
            }
          : undefined
      }
    >
      <p aria-live="polite" className="sr-only" data-outline-said>
        {said}
      </p>
      {canEdit ? <SaveSlot {...status} /> : null}
      {outline.state === 'error' ? (
        <div
          role="alert"
          data-outline-failed
          className="border-lv-danger rounded-app-lg flex flex-wrap items-center justify-between gap-3 border p-3"
        >
          <p className="m-0">
            {outline.message || COURSE_WORDS.refused['try-again']}
          </p>
          <Button onClick={() => void ops.again()}>{COURSE_WORDS.again}</Button>
        </div>
      ) : null}

      {items.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-lv-text-2 m-0 me-auto" data-outline-count>
            {WORDS.count(steps, sections.length)}
          </p>
          {canEdit ? <SaveStatus {...status} className="md:hidden" /> : null}
          {items.length >= FIND_FROM ? (
            <label className="relative flex min-w-0 items-center">
              <span className="sr-only">{WORDS.find}</span>
              <SearchIcon
                size={16}
                className="text-lv-text-3 pointer-events-none absolute start-2.5"
              />
              <input
                type="search"
                value={find}
                placeholder={WORDS.find}
                onChange={(event) => setFind(event.target.value)}
                className={cn(fieldBox, 'w-48 ps-8')}
              />
            </label>
          ) : null}
          {sections.length > 1 ? (
            <Button
              size="sm"
              look="ghost"
              onClick={() =>
                setFolded(
                  folded.size
                    ? new Set()
                    : new Set(sections.map((one) => one.id))
                )
              }
            >
              {folded.size ? WORDS.unfoldAll : WORDS.foldAll}
            </Button>
          ) : null}
          {canEdit ? (
            <>
              <Tip
                label={undoes ? `${WORDS.undo}: ${undoes}` : WORDS.undo}
                keys="⌘Z"
              >
                <Button
                  size="sm"
                  look="ghost"
                  disabled={undoes === null}
                  onClick={undo}
                  data-undo
                >
                  <UndoIcon size={16} />
                  {WORDS.undo}
                </Button>
              </Tip>
              <Menu
                label={WORDS.more(COURSE_WORDS.tabs.outline)}
                trigger={<DotsIcon />}
                iconOnly
                items={[
                  {
                    label: WORDS.levels.open,
                    icon: <TextIcon size={16} />,
                    onSelect: () => setLevelsOpen(true),
                  },
                  {
                    label: WORDS.removedList,
                    icon: <ClockIcon size={16} />,
                    onSelect: () => setRemovedOpen(true),
                  },
                ]}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {rows.length ? (
        <ol
          ref={list}
          aria-label={WORDS.title}
          data-outline-list
          className="border-lv-line bg-lv-surface rounded-app-lg m-0 flex min-w-0 list-none flex-col border p-0"
        >
          {rows.map(({ item, level, steps: inside, open }) => (
            <OutlineRow
              key={keyOf(item.id)}
              name={keyOf(item.id)}
              item={item}
              level={level}
              steps={inside}
              open={open}
              canEdit={canEdit}
              naming={naming === item.id}
              carried={dragged?.id === item.id}
              drop={dragged?.over === item.id ? dragged.where : null}
              href={
                // A line that's still being added has no address yet.
                item.kind === 'section' || item.id.startsWith('new-')
                  ? null
                  : lessonPath(workspaceId, courseId, item.id)
              }
              timed={item.rules.availability.some((one) => one.t !== 'now')}
              asks={asks}
            />
          ))}
        </ol>
      ) : items.length ? (
        <p className="m-0">{WORDS.findNone}</p>
      ) : composer ? null : (
        <div className="border-lv-line rounded-app-lg border border-dashed">
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={WORDS.empty.title}
            className="py-10"
          >
            {WORDS.empty.body}
          </EmptyState>
        </div>
      )}

      {canEdit ? (
        composer ? (
          <Composer
            box={box}
            kind={composer.kind}
            into={into?.title ?? null}
            onKind={(kind) => setComposer({ ...composer, kind })}
            onAdd={add}
            onDone={() => setComposer(null)}
          />
        ) : (
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Button
              look="primary"
              onClick={() => openComposer(null, 'lesson')}
              data-add-lesson
            >
              <PlusIcon size={16} />
              {WORDS.addLesson}
            </Button>
            <Button onClick={() => setBring('files')} data-bring-files>
              <FolderIcon size={16} />
              {WORDS.addFiles}
            </Button>
            <Button onClick={() => setBring('list')} data-bring-a-list>
              <TextIcon size={16} />
              {WORDS.addList}
            </Button>
          </div>
        )
      ) : null}

      {canEdit ? (
        <>
          <MenuBox
            ref={menu}
            id="outline-row-menu"
            label={WORDS.more(chosen?.title ?? '')}
            items={menuItems}
            from={menuButton}
          />
          <ItemSettings
            item={items.find((one) => one.id === settings) ?? null}
            items={items}
            timezone={timezone}
            onChange={(id, next) => ops.edit(id, { rules: next })}
            onClose={() => setSettings(null)}
          />
          <MoveTo
            item={items.find((one) => one.id === moving) ?? null}
            items={items}
            onMove={move}
            onClose={() => setMoving(null)}
          />
          <BringLessons
            how={bring}
            dropped={dropped}
            items={items}
            onAdd={addMany}
            onClose={() => {
              setBring(null);
              setDropped(null);
            }}
          />
          <RemovedLessons
            open={removedOpen}
            workspaceId={workspaceId}
            courseId={courseId}
            onPutBack={(id, title) => {
              if (ops.putBack(id, null)) toast.show(WORDS.putBackDone(title));
            }}
            onClose={() => setRemovedOpen(false)}
          />
          <LevelNames
            open={levelsOpen}
            names={levels.names}
            onSave={(names) => void saveLevels(names)}
            onClose={() => setLevelsOpen(false)}
          />
        </>
      ) : null}
    </div>
  );
}

/** Where a long course starts to open with its sections folded. */
const FOLD_FROM = 150;

/** A long course opens on its first section, so a phone draws it at once. */
const foldedAtFirst = (items: Draft['items']): ReadonlySet<string> =>
  items.length < FOLD_FROM
    ? new Set()
    : new Set(
        items
          .filter((one) => one.kind === 'section' && one.parent === null)
          .slice(1)
          .map((one) => one.id)
      );

/** How deep a section's own inside would be; 0 at the top. */
const placesFor = (
  items: Parameters<typeof placesOf>[0],
  parent: string | null
) => (parent === null ? 0 : placesOf(items).line(parent).length);
