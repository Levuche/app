'use client';

import {
  type DragEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '@levuche/kit';
import { CloseIcon } from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { Dialog, DialogActions } from '@/components/app-ui/dialog';
import { SelectField, TextArea } from '@/components/app-ui/field';
import { IconButton } from '@/components/icon-button';
import type { NewTree } from '@/lib/courses/content-store';
import { filesDropped, filesOfInput } from '@/lib/courses/builder/dropped';
import {
  IMPORT_MAX,
  type Line,
  linesOfFiles,
  linesOfText,
  textOfFile,
  type TreeOf,
  treeOf,
} from '@/lib/courses/builder/import';
import type { Place } from '@/lib/courses/builder/outline';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { placesOf } from '@/lib/courses/opens';
import { LEVELS_MAX } from '@/lib/courses/publish-rules';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.bring;

export type Bring = 'files' | 'list';

/** Many lessons at once, with what goes into each, in reading order. */
export interface Brought {
  trees: NewTree[];
  to: Place;
  /** One for each line of the trees; null for a section or a bare title. */
  lines: Line<File>[];
}

const flat = (trees: readonly TreeOf<File>[]): Line<File>[] =>
  trees.flatMap((one) => [one.line, ...flat(one.inside)]);
const asNew = (trees: readonly TreeOf<File>[]): NewTree[] =>
  trees.map((one) => ({
    kind: one.kind,
    title: one.title,
    ...(one.inside.length ? { inside: asNew(one.inside) } : {}),
  }));

/**
 * A folder of files, or a pasted list, as lessons: choose, look it over and
 * change what isn't right, then add it all in one step.
 */
export function BringLessons({
  how,
  dropped,
  items,
  onAdd,
  onClose,
}: {
  how: Bring | null;
  /** Files let go over the outline itself: straight to looking it over. */
  dropped: { path: string; type: string; file: File }[] | null;
  items: readonly OutlineItem[];
  onAdd: (brought: Brought) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [lines, setLines] = useState<Line<File>[] | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const [none, setNone] = useState<string | null>(null);
  const [parent, setParent] = useState('');
  const [shown, setShown] = useState<Bring>('files');
  const open = how !== null;
  if (how && how !== shown) setShown(how);

  const look = (next: Line<File>[], leftOut: string[] = []) => {
    if (next.length > IMPORT_MAX) return setNone(WORDS.tooMany(IMPORT_MAX));
    setNone(next.length ? null : WORDS.none);
    setLeft(leftOut);
    setLines(next.length ? next : null);
  };
  const takeFiles = (files: { path: string; type: string; file: File }[]) => {
    const found = linesOfFiles(files, LEVELS_MAX);
    look(found.lines, found.left);
  };
  const [taken, setTaken] = useState<typeof dropped>(null);
  if (dropped && dropped !== taken) {
    setTaken(dropped);
    takeFiles(dropped);
  }

  useEffect(() => {
    const el = dialog.current;
    if (open && !el?.open) el?.showModal();
    if (!open && el?.open) el.close();
  }, [open]);

  const places = placesOf(items);
  const deep = lines ? Math.max(...lines.map((one) => one.level)) : 1;
  const sections = items.filter(
    (one) =>
      one.kind === 'section' && places.line(one.id).length + deep <= LEVELS_MAX
  );
  const steps = lines?.filter((one) => !one.section && one.title.trim()) ?? [];

  const add = () => {
    if (!lines) return;
    const trees = treeOf(lines);
    if (!trees.length) return;
    const into = sections.some((one) => one.id === parent) ? parent : null;
    onAdd({
      trees: asNew(trees),
      to: { parent: into, after: places.inside(into).at(-1)?.id ?? null },
      lines: flat(trees),
    });
    setText('');
    dialog.current?.close();
  };
  // The typed list stays: Escape in its box must not throw it away.
  const reset = () => {
    setLines(null);
    setLeft([]);
    setNone(null);
    setParent('');
    onClose();
  };

  return (
    <Dialog
      ref={dialog}
      id="bring-lessons"
      title={
        lines
          ? WORDS.check
          : shown === 'files'
            ? WORDS.filesTitle
            : WORDS.listTitle
      }
      detail
      onClose={reset}
    >
      {lines ? (
        <>
          <p className="text-lv-text-2 m-0">{WORDS.checkIntro}</p>
          {left.length ? (
            <p role="status" className="m-0">
              {WORDS.leftOut(left.join(', '))}
            </p>
          ) : null}
          <LinesList lines={lines} onChange={setLines} />
          {sections.length ? (
            <SelectField
              label={WORDS.where}
              value={parent}
              onChange={(event) => setParent(event.target.value)}
              className="max-w-app-form"
            >
              <option value="">{WORDS.whereEnd}</option>
              {sections.map((one) => (
                <option key={one.id} value={one.id}>
                  {WORDS.whereIn(one.title)}
                </option>
              ))}
            </SelectField>
          ) : null}
          <DialogActions>
            <Button onClick={() => setLines(null)}>{WORDS.back}</Button>
            <Button
              look="primary"
              onClick={add}
              disabled={!lines.some((one) => one.title.trim())}
              data-bring-add
            >
              {WORDS.go(steps.length)}
            </Button>
          </DialogActions>
        </>
      ) : shown === 'files' ? (
        <FilesChoice onFiles={takeFiles} />
      ) : (
        <>
          <p className="text-lv-text-2 m-0">{WORDS.listBody}</p>
          <TextArea
            label={WORDS.listLabel}
            value={text}
            rows={12}
            placeholder={WORDS.listExample}
            onChange={(event) => setText(event.target.value)}
            className="max-w-app-form"
            data-bring-list
          />
          <div className="flex flex-wrap gap-2">
            <Button
              look="primary"
              disabled={!text.trim()}
              onClick={() => look(linesOfText(text, LEVELS_MAX))}
              data-bring-look
            >
              {WORDS.check}
            </Button>
            <FileButton
              words={WORDS.chooseList}
              accept=".txt,.csv,.md,text/plain,text/csv"
              onFiles={async ([file]) => {
                if (!file) return;
                // A list of titles is small; anything else isn't one.
                if (file.size > 1_000_000) return setNone(WORDS.none);
                const read = textOfFile(file.name, await file.text());
                setText(read);
                look(linesOfText(read, LEVELS_MAX));
              }}
            />
          </div>
        </>
      )}
      {none ? (
        <p role="alert" className="m-0" data-bring-none>
          {none}
        </p>
      ) : null}
    </Dialog>
  );
}

/** What was found, each line to be renamed, switched or left out. */
function LinesList({
  lines,
  onChange,
}: {
  lines: Line<File>[];
  onChange: (lines: Line<File>[]) => void;
}) {
  const set = (at: number, patch: Partial<Line<File>>) =>
    onChange(lines.map((one, i) => (i === at ? { ...one, ...patch } : one)));
  return (
    <ol className="border-lv-line rounded-app-lg m-0 flex list-none flex-col border p-0">
      {lines.map((line, i) => (
        <li
          key={i}
          data-line={line.section ? 'section' : 'lesson'}
          style={{ paddingInlineStart: `${(line.level - 1) * 1.25 + 0.5}rem` }}
          className={cn(
            'border-lv-line flex min-w-0 items-center gap-1 border-b py-1 pe-1 [contain-intrinsic-size:auto_41px] [content-visibility:auto] last:border-b-0',
            line.section && 'bg-lv-surface-2/60'
          )}
        >
          <input
            aria-label={WORDS.nameOf(i + 1)}
            value={line.title}
            maxLength={150}
            dir="auto"
            onChange={(event) => set(i, { title: event.target.value })}
            className={cn(
              'text-lv-text rounded-app-sm focus:border-lv-focus hover:border-lv-line-strong pointer-fine:text-app-body h-8 min-w-0 flex-1 border border-transparent bg-transparent px-2 text-base pointer-coarse:h-11',
              line.section && 'font-semibold'
            )}
          />
          <Button
            size="sm"
            look="ghost"
            aria-label={WORDS.switchTo(
              line.title,
              (line.section ? WORDS.asLesson : WORDS.asSection).toLowerCase()
            )}
            onClick={() => set(i, { section: !line.section })}
          >
            {line.section ? WORDS.asSection : WORDS.asLesson}
          </Button>
          <IconButton
            label={WORDS.leaveOut(line.title)}
            icon={<CloseIcon size={16} />}
            onClick={() => onChange(lines.filter((_, at) => at !== i))}
          />
        </li>
      ))}
    </ol>
  );
}

function FilesChoice({
  onFiles,
}: {
  onFiles: (files: { path: string; type: string; file: File }[]) => void;
}) {
  const [over, setOver] = useState(false);
  const drop = async (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    onFiles(await filesDropped(event.dataTransfer));
  };
  return (
    <>
      <p className="text-lv-text-2 m-0">{WORDS.filesBody}</p>
      <div
        data-drop-files
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => void drop(event)}
        className={cn(
          'border-lv-line-strong rounded-app-lg flex min-h-48 flex-col items-center justify-center gap-4 border-2 border-dashed p-6 text-center',
          over && 'border-lv-brand bg-lv-surface-2'
        )}
      >
        <p className="m-0 font-semibold pointer-coarse:hidden">
          {over ? WORDS.dropNow : WORDS.drop}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <FileButton
            words={WORDS.chooseFiles}
            multiple
            onFiles={(files) => onFiles(filesOfInput(files))}
          />
          <span className="pointer-coarse:hidden">
            <FileButton
              words={WORDS.chooseFolder}
              folder
              onFiles={(files) => onFiles(filesOfInput(files))}
            />
          </span>
        </div>
      </div>
    </>
  );
}

/** A button that opens the device's own file picker. */
export function FileButton({
  words,
  accept,
  multiple,
  folder,
  onFiles,
  look,
  boxRef,
}: {
  words: string;
  accept?: string;
  multiple?: boolean;
  folder?: boolean;
  onFiles: (files: File[]) => void;
  look?: 'primary';
  boxRef?: RefObject<HTMLInputElement | null>;
}) {
  const own = useRef<HTMLInputElement>(null);
  const box = boxRef ?? own;
  return (
    <>
      <Button look={look} onClick={() => box.current?.click()}>
        {words}
      </Button>
      <input
        ref={box}
        type="file"
        hidden
        aria-label={words}
        accept={accept}
        multiple={multiple || folder}
        {...(folder ? { webkitdirectory: '' } : {})}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // The same file chosen again is a change too.
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
