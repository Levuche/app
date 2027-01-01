'use client';

import { cn } from '@levuche/kit';
import {
  addColumnAfter,
  addRowAfter,
  deleteColumn,
  deleteRow,
  deleteTable,
} from '@tiptap/pm/tables';
import type { Command } from '@tiptap/pm/state';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BulletListIcon,
  CodeIcon,
  LinkIcon,
  NumberedListIcon,
  PlusIcon,
} from '@/components/app-icons';
import { Button } from '@/components/app-ui/button';
import { fieldBox } from '@/components/app-ui/field';
import { Menu, type MenuItem } from '@/components/app-ui/menu';
import { Tip } from '@/components/app-ui/tooltip';
import { buttonClasses } from '@/lib/button';
import {
  CALLOUTS,
  COLUMNS_MAX,
  lessonDocText,
  toLessonDoc,
} from '@/lib/courses/builder/lesson-doc';
import type { EditorNode } from '@/lib/rich-editor-doc';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { TEXT_NODES } from './text-nodes';

const WORDS = COURSE_WORDS.textBox;
const STYLES = ['paragraph', 'heading2', 'heading3'] as const;

const look = cn(
  fieldBox,
  'min-h-24 py-2 leading-relaxed whitespace-pre-wrap [&_p]:m-0 [&_p+p]:mt-2 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-6 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-6',
  '[&_h4]:mt-3 [&_h4]:mb-1 [&_h4]:text-xl [&_h4]:font-semibold [&_h5]:mt-3 [&_h5]:mb-1 [&_h5]:text-lg [&_h5]:font-semibold',
  '[&_mark]:bg-lv-accent-soft [&_a]:text-lv-link [&_a]:underline [&_code]:font-mono',
  '[&_blockquote]:border-lv-line-strong [&_blockquote]:my-2 [&_blockquote]:ms-0 [&_blockquote]:border-s-4 [&_blockquote]:ps-3',
  '[&_[data-callout]]:border-lv-line-strong [&_[data-callout]]:bg-lv-surface-2 [&_[data-callout]]:rounded-app-md [&_[data-callout]]:my-2 [&_[data-callout]]:border [&_[data-callout]]:p-3 [&_[data-callout=warning]]:border-lv-danger',
  '[&_pre]:bg-lv-surface-2 [&_pre]:rounded-app-md [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:p-3 [&_pre]:text-sm [&_pre]:whitespace-pre',
  '[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border-lv-line-strong [&_th]:border-lv-line-strong [&_td]:min-w-24 [&_td]:border [&_td]:p-2 [&_td]:align-top [&_th]:bg-lv-surface-2 [&_th]:min-w-24 [&_th]:border [&_th]:p-2 [&_th]:text-start [&_th]:align-top [&_.selectedCell]:bg-lv-accent-soft',
  '[&_p.is-editor-empty:first-child]:before:text-lv-text-3 [&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-start [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]'
);

const startTable = (): EditorNode => ({
  type: 'table',
  content: [0, 1, 2].map((row) => ({
    type: 'tableRow',
    content: [0, 1].map(() => ({
      type: row ? 'tableCell' : 'tableHeader',
      content: [{ type: 'paragraph' }],
    })),
  })),
});

/**
 * Words with headings, lists, links, quotes, boxed remarks, code and tables.
 * What it gives back is what a lesson keeps (lesson-doc.ts).
 */
export function TextBox({
  label,
  value,
  onChange,
  disabled,
  problem,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  disabled?: boolean;
  problem?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  // What this box gave last: only a change from elsewhere is loaded.
  const last = useRef(value);
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  });
  const [linking, setLinking] = useState<string | null>(null);
  const [start] = useState(() => toLessonDoc(value));
  const editorProps = useMemo(
    () => ({
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        ...(problem ? { 'aria-describedby': `${id}-problem` } : {}),
        class: look,
      },
    }),
    [id, label, problem]
  );
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? 'end' : false,
    editable: !disabled,
    textDirection: 'auto',
    extensions: TEXT_NODES,
    content: start,
    editorProps,
    onUpdate: ({ editor: now }) => {
      const text = lessonDocText(now.getJSON() as EditorNode);
      if (text === last.current) return;
      last.current = text;
      changed.current(text);
    },
  });
  useEffect(() => {
    if (!editor || value === last.current) return;
    last.current = value;
    editor.commands.setContent(toLessonDoc(value), { emitUpdate: false });
  }, [editor, value]);
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  const state = useEditorState({
    editor,
    selector: ({ editor: now }) =>
      now && {
        bold: now.isActive('bold'),
        italic: now.isActive('italic'),
        link: now.isActive('link'),
        bullets: now.isActive('bulletList'),
        numbers: now.isActive('orderedList'),
        style: now.isActive('heading', { level: 3 })
          ? ('heading3' as const)
          : now.isActive('heading')
            ? ('heading2' as const)
            : ('paragraph' as const),
        table: now.isActive('table'),
      },
  });
  if (disabled)
    return (
      <div className="[&_[role=textbox]]:border-transparent [&_[role=textbox]]:bg-transparent [&_[role=textbox]]:px-0">
        <EditorContent editor={editor} />
      </div>
    );

  const chain = () => editor!.chain().focus();
  const button = (
    name: string,
    pressed: boolean | undefined,
    run: () => void,
    drawn: ReactNode,
    keys?: string
  ) => (
    <Tip label={name} keys={keys}>
      <button
        type="button"
        aria-pressed={Boolean(pressed)}
        aria-label={name}
        disabled={!editor}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
        className={cn(
          buttonClasses('quiet', 'min-w-9 px-2', 'sm'),
          pressed && 'bg-lv-surface-3 text-lv-text'
        )}
      >
        {drawn}
      </button>
    </Tip>
  );
  const mark = (name: string) => () => void chain().toggleMark(name).run();
  /** Puts a block where the cursor is, with a line to write in under it. */
  const insert = (node: EditorNode) => () => {
    const at = editor!.state.selection.from;
    chain()
      .insertContent([node, { type: 'paragraph' }])
      .run();
    editor!.commands.focus(at + (node.type === 'table' ? 4 : 2));
  };
  const more: MenuItem[] = editor
    ? [
        {
          label: WORDS.quote,
          onSelect: () => void chain().toggleWrap('quote').run(),
        },
        ...CALLOUTS.map((tone) => ({
          label: WORDS.callouts[tone],
          onSelect: () => void chain().toggleWrap('callout', { tone }).run(),
        })),
        {
          label: WORDS.codeBlock,
          icon: <CodeIcon size={16} />,
          onSelect: () =>
            void chain().toggleNode('codeBlock', 'paragraph').run(),
        },
        ...(state?.table
          ? []
          : [{ label: WORDS.table, onSelect: insert(startTable()) }]),
        { label: WORDS.underline, onSelect: mark('underline') },
        { label: WORDS.strike, onSelect: mark('strike') },
        { label: WORDS.highlight, onSelect: mark('highlight') },
        { label: WORDS.code, onSelect: mark('code') },
      ]
    : [];
  const inTable = (command: Command) => () => {
    command(editor!.state, editor!.view.dispatch);
    editor!.commands.focus();
  };
  const columns = () => {
    const { $from } = editor!.state.selection;
    for (let deep = $from.depth; deep > 0; deep--)
      if ($from.node(deep).type.name === 'tableRow')
        return $from.node(deep).childCount;
    return 0;
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-text-box>
      <div
        role="toolbar"
        aria-label={WORDS.bar}
        aria-controls={id}
        className="flex flex-wrap items-center gap-1"
      >
        <select
          aria-label={WORDS.style}
          value={state?.style ?? 'paragraph'}
          disabled={!editor}
          onChange={(event) => {
            const style = event.target.value;
            if (style === 'paragraph') chain().setNode('paragraph').run();
            else
              chain()
                .setNode('heading', { level: style === 'heading3' ? 3 : 2 })
                .run();
          }}
          className={cn(
            fieldBox,
            'h-app-control-sm text-app-small w-auto min-w-0 py-0 pe-7'
          )}
        >
          {STYLES.map((one) => (
            <option key={one} value={one}>
              {WORDS.styles[one]}
            </option>
          ))}
        </select>
        {button(WORDS.bold, state?.bold, mark('bold'), <b>B</b>, '⌘B')}
        {button(
          WORDS.italic,
          state?.italic,
          mark('italic'),
          <i className="font-serif">I</i>,
          '⌘I'
        )}
        {button(
          WORDS.link,
          state?.link,
          () =>
            state?.link
              ? void chain().extendMarkRange('link').unsetLink().run()
              : setLinking('https://'),
          <LinkIcon size={16} aria-hidden />
        )}
        {button(
          WORDS.bullets,
          state?.bullets,
          () => void chain().toggleBulletList().run(),
          <BulletListIcon size={16} aria-hidden />,
          '⌘⇧8'
        )}
        {button(
          WORDS.numbers,
          state?.numbers,
          () => void chain().toggleOrderedList().run(),
          <NumberedListIcon size={16} aria-hidden />,
          '⌘⇧7'
        )}
        <Menu
          label={WORDS.insert}
          trigger={<PlusIcon size={16} />}
          iconOnly
          items={more}
        />
      </div>
      {state?.table ? (
        <div
          role="toolbar"
          aria-label={WORDS.tableBar}
          aria-controls={id}
          data-table-bar
          className="flex flex-wrap items-center gap-1"
        >
          {(
            [
              [WORDS.row, addRowAfter],
              [WORDS.column, addColumnAfter],
              [WORDS.rowGone, deleteRow],
              [WORDS.columnGone, deleteColumn],
              [WORDS.tableGone, deleteTable],
            ] as const
          ).map(([name, command]) => (
            <Button
              key={name}
              size="sm"
              look="ghost"
              disabled={command === addColumnAfter && columns() >= COLUMNS_MAX}
              onMouseDown={(event) => event.preventDefault()}
              onClick={inTable(command)}
            >
              {name}
            </Button>
          ))}
        </div>
      ) : null}
      {linking !== null ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const href = linking.trim();
            setLinking(null);
            if (!href || href === 'https://') return;
            // With no words chosen, the address itself is what's pressed.
            if (editor!.state.selection.empty)
              chain()
                .insertContent({
                  type: 'text',
                  text: href,
                  marks: [{ type: 'link', attrs: { href } }],
                })
                .run();
            else chain().extendMarkRange('link').setLink({ href }).run();
          }}
        >
          <label
            htmlFor={`${id}-link`}
            className="text-app-small font-semibold"
          >
            {WORDS.linkTo}
          </label>
          <input
            id={`${id}-link`}
            value={linking}
            autoFocus
            inputMode="url"
            onChange={(event) => setLinking(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              setLinking(null);
              editor?.commands.focus();
            }}
            className={cn(
              fieldBox,
              'h-app-control-sm text-app-small w-auto min-w-0 flex-1'
            )}
          />
          <Button type="submit" size="sm">
            {WORDS.linkAdd}
          </Button>
          <Button
            type="button"
            size="sm"
            look="ghost"
            onClick={() => {
              setLinking(null);
              editor?.commands.focus();
            }}
          >
            {WORDS.cancel}
          </Button>
        </form>
      ) : null}
      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className={look} aria-busy>
          {WORDS.noHtml}
        </div>
      )}
      {problem ? (
        <p id={`${id}-problem`} className="text-app-small text-lv-danger m-0">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
