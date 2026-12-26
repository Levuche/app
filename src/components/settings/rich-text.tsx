'use client';

import {
  MAX_RICH_TEXT_FONTS,
  RICH_LINE_STYLES,
  RICH_SIZES,
  richFontFamily,
  richTextIssues,
  richTextProblems,
  SITE_FONTS,
  type RichLineStyle,
  type RichSize,
} from '@levuche/ui';
import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import Bold from '@tiptap/extension-bold';
import Document from '@tiptap/extension-document';
import HardBreak from '@tiptap/extension-hard-break';
import Highlight from '@tiptap/extension-highlight';
import Italic from '@tiptap/extension-italic';
import Link from '@tiptap/extension-link';
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list';
import Paragraph from '@tiptap/extension-paragraph';
import Strike from '@tiptap/extension-strike';
import Text from '@tiptap/extension-text';
import Underline from '@tiptap/extension-underline';
import { UndoRedo } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { cn } from '@levuche/kit';
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BulletListIcon,
  LinkIcon,
  NumberedListIcon,
} from '@/components/app-icons';
import { Tip } from '@/components/app-ui/tooltip';
import { FontPicker } from '@/components/font-picker';
import { buttonClasses } from '@/lib/button';
import { textLength, textLimit } from '@/lib/field-limits';
import {
  editorColor,
  editorDocText,
  toEditorDoc,
  type EditorNode,
} from '@/lib/rich-editor-doc';
import { fieldBox } from '@/lib/app-ui';
import { PageFonts } from './font';
import { PagePicker, useOwnPages } from './own-pages';
import {
  FieldRow,
  LengthCount,
  asText,
  describedByAll,
  partIds,
  type ControlProps,
} from './parts';

/*
 * The rich text editor (Levuche/ui#469, app#1151) for a field drawn as rich
 * text (`rich` in ui's settings): text blocks, quotes, FAQ answers. Words can
 * be bold, italic, underlined, struck through, highlighted, linked, in a
 * colour, a font or a size, and a paragraph can take one of the page's
 * named styles. Built on Tiptap (ProseMirror): keyboard shortcuts as in any
 * editor (⌘B, ⌘I, ⌘U, ⌘⇧S, ⌘Z), and a paste keeps only these marks. The
 * menus are the device's own selects, which a phone shows as a sheet, and
 * the font is the font picker's sheet. What it saves is markdown when
 * markdown can say it, and a rich document otherwise (rich-editor-doc.ts).
 */

/** The page's named styles a paragraph can take, in creators' words. */
const LINE_STYLE_LABELS: Record<RichLineStyle | 'none', string> = {
  none: 'Paragraph',
  title: 'Title',
  subtitle: 'Subtitle',
  body: 'Body',
  small: 'Small print',
};

/**
 * What a rich field says under it in the editor. The field's own help tells
 * agents how to write it as Markdown; here the bar does that.
 */
const RICH_HELP =
  'Select words, then style them with the bar above. Typing **bold**, or a line that starts with - or 1., works too.';

const SIZE_LABELS: Record<RichSize | 'none', string> = {
  none: 'Usual size',
  small: 'Smaller',
  large: 'Larger',
  xlarge: 'Largest',
};

/** Colours to start from: the page's own, then a few that read on most cards. */
const COLOUR_CHOICES = [
  ['#c2410c', 'Orange'],
  ['#b91c1c', 'Red'],
  ['#15803d', 'Green'],
  ['#1d4ed8', 'Blue'],
  ['#7e22ce', 'Purple'],
  ['#111111', 'Black'],
] as const;

/** A paragraph's named style, kept as `lineStyle` and drawn as ui draws it. */
const LineStyle = Extension.create({
  name: 'lineStyle',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          lineStyle: {
            default: null,
            // A paste never brings a style.
            parseHTML: () => null,
            renderHTML: (attrs: { lineStyle?: string | null }) =>
              attrs.lineStyle ? { 'data-rich-style': attrs.lineStyle } : {},
          },
        },
      },
    ];
  },
});

/**
 * A run's colour, font and size, as one mark. Only a colour comes in with a
 * paste (made #rrggbb when it can be); a font or size never does.
 */
const TextStyle = Mark.create({
  name: 'textStyle',
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: HTMLElement) => editorColor(element.style.color),
        renderHTML: (attrs: { color?: string | null }) =>
          attrs.color ? { style: `color: ${attrs.color}` } : {},
      },
      font: {
        default: null,
        parseHTML: () => null,
        renderHTML: (attrs: { font?: string | null }) => {
          const family = attrs.font ? richFontFamily(attrs.font) : undefined;
          return family ? { style: `font-family: ${family}` } : {};
        },
      },
      size: {
        default: null,
        parseHTML: () => null,
        renderHTML: (attrs: { size?: string | null }) =>
          attrs.size === 'small' ||
          attrs.size === 'large' ||
          attrs.size === 'xlarge'
            ? {
                style: `font-size: ${{ small: 0.85, large: 1.25, xlarge: 1.6 }[attrs.size]}em`,
              }
            : {},
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: (element) =>
          editorColor((element as HTMLElement).style.color) ? {} : false,
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
});

/**
 * What the editor can do, one list for every editor: Tiptap sets itself up
 * again whenever a drawing hands it a new one, so with a new list each time
 * it did so on every key.
 */
const EXTENSIONS = [
  Document,
  Paragraph,
  Text,
  HardBreak,
  Bold,
  Italic,
  Strike,
  Underline,
  Highlight,
  Link.configure({
    openOnClick: false,
    autolink: false,
    protocols: ['mailto', 'tel'],
    HTMLAttributes: { rel: null, target: null },
  }),
  BulletList,
  OrderedList,
  ListItem,
  UndoRedo,
  LineStyle,
  TextStyle,
];

/** Every font the editor's words use, from its document. */
function fontsIn(node: EditorNode, found = new Set<string>()) {
  for (const mark of node.marks ?? [])
    if (mark.type === 'textStyle' && mark.attrs.font)
      found.add(mark.attrs.font);
  for (const child of node.content ?? []) fontsIn(child, found);
  return found;
}

/** A rich font reference for a picker choice, and back. */
function fontRef(choice: string, own: readonly string[]) {
  if (choice.startsWith('g:')) return choice;
  if (SITE_FONTS.some((font) => font.id === choice)) return choice;
  return own.includes(choice) ? `u:${choice}` : null;
}
const pickerChoice = (ref: string | null | undefined) =>
  ref?.startsWith('u:') ? ref.slice(2) : (ref ?? null);

export function RichTextControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const page = useContext(PageFonts);
  const own = page?.own ?? [];
  const limit = textLimit(field) ?? 5000;
  const saved = asText(value);
  // What this editor last saved, so a change from outside (undo in the
  // editor's own history, another tab) loads, and its own doesn't loop.
  const last = useRef(saved);
  const [linking, setLinking] = useState<string | null>(null);
  // Words can link to the site's own pages, as a section's link does.
  const sitePages = useOwnPages('href', linking ?? '');
  const [mine, setMine] = useState('#c2410c');

  // The words and how the box looks, the same objects until they change (see
  // EXTENSIONS). A value from outside is loaded in the effect below.
  const content = useMemo(() => toEditorDoc(saved), [saved]);
  const hasHelp = Boolean(field.help);
  const editorProps = useMemo(() => {
    const at = partIds(id);
    return {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': at.label,
        'aria-describedby':
          describedByAll(hasHelp && at.help, at.count) ?? at.count,
        class: cn(
          fieldBox,
          'min-h-24 py-2 leading-relaxed whitespace-pre-wrap [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:m-0 [&_ul]:list-disc [&_ul]:ps-5',
          '[&_[data-rich-style=title]]:text-[1.6em] [&_[data-rich-style=title]]:font-bold [&_[data-rich-style=subtitle]]:text-[1.2em] [&_[data-rich-style=subtitle]]:font-semibold [&_[data-rich-style=small]]:text-[0.85em]',
          '[&_mark]:bg-lv-accent-soft [&_a]:text-lv-link [&_a]:underline'
        ),
      },
    };
  }, [id, hasHelp]);

  const editor = useEditor({
    // Drawn on the server as an empty box, then filled in the browser.
    immediatelyRender: false,
    editable: !disabled,
    // Each paragraph and list item finds its own way from its words, so
    // Arabic and Hebrew type right to left beside English (ui#471).
    textDirection: 'auto',
    extensions: EXTENSIONS,
    content,
    editorProps,
    onUpdate: ({ editor: now }) => {
      const text = editorDocText(now.getJSON() as EditorNode);
      last.current = text;
      onChange(text);
    },
  });

  // A value changed from outside the editor is loaded into it.
  useEffect(() => {
    if (!editor || saved === last.current) return;
    last.current = saved;
    editor.commands.setContent(toEditorDoc(saved), { emitUpdate: false });
  }, [editor, saved]);
  // Without its `false`, Tiptap reports this as a change to the words, and
  // only opening a section would save it and mark the draft changed.
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  const state = useEditorState({
    editor,
    selector: ({ editor: now }) => {
      if (!now) return null;
      const style = now.getAttributes('textStyle');
      return {
        bold: now.isActive('bold'),
        italic: now.isActive('italic'),
        underline: now.isActive('underline'),
        strike: now.isActive('strike'),
        highlight: now.isActive('highlight'),
        link: now.isActive('link'),
        bullets: now.isActive('bulletList'),
        numbers: now.isActive('orderedList'),
        lineStyle: (now.getAttributes('paragraph').lineStyle ?? 'none') as
          RichLineStyle | 'none',
        color: (style.color as string | null) ?? null,
        font: (style.font as string | null) ?? null,
        size: (style.size as RichSize | null) ?? 'none',
        fonts: [...fontsIn(now.getJSON() as EditorNode)],
      };
    },
  });

  const length = textLength(saved);
  const problems = richTextProblems(saved);
  const warnings = richTextIssues(saved, { fill: page?.fill });
  const full = (state?.fonts.length ?? 0) >= MAX_RICH_TEXT_FONTS;

  const toggle = (
    label: string,
    pressed: boolean | undefined,
    run: () => void,
    look: ReactNode,
    keys: string
  ) => (
    <Tip label={label} keys={keys || undefined}>
      <button
        type="button"
        aria-pressed={Boolean(pressed)}
        aria-label={label}
        disabled={disabled || !editor}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
        className={cn(
          buttonClasses('quiet', 'min-w-9 px-2', 'sm'),
          pressed && 'bg-lv-surface-3 text-lv-text'
        )}
      >
        {look}
      </button>
    </Tip>
  );

  const setStyle = (attrs: Record<string, unknown>) => {
    if (!editor) return;
    const now = editor.getAttributes('textStyle');
    const next = { ...now, ...attrs };
    const chain = editor.chain().focus();
    if (!next.color && !next.font && !next.size)
      chain.unsetMark('textStyle').run();
    else chain.setMark('textStyle', next).run();
  };

  const select = cn(
    fieldBox,
    'h-app-control-sm w-auto min-w-0 py-0 pe-7 text-app-small'
  );

  return (
    <FieldRow
      id={id}
      field={field.help ? { ...field, help: RICH_HELP } : field}
      layout="stacked"
      after={
        <>
          <LengthCount id={id} length={length} limit={limit} />
          {problems.map((line) => (
            <p
              key={line}
              data-setting-note="problem"
              className="text-lv-text text-app-small m-0"
            >
              <strong>To fix: </strong>
              {line}
            </p>
          ))}
          {warnings.map((one) => (
            <p
              key={one.message}
              data-setting-note="warning"
              className="text-lv-text text-app-small m-0"
            >
              <strong>Check: </strong>
              {one.message} {one.fix}
            </p>
          ))}
        </>
      }
    >
      <div className="flex flex-col gap-1.5" data-rich-editor="">
        <div
          role="toolbar"
          aria-label={`Style for ${field.label.toLowerCase()}`}
          aria-controls={id}
          className="flex flex-wrap items-center gap-1"
        >
          {toggle(
            'Bold',
            state?.bold,
            () => editor?.chain().focus().toggleBold().run(),
            <b>B</b>,
            '⌘B'
          )}
          {toggle(
            'Italic',
            state?.italic,
            () => editor?.chain().focus().toggleItalic().run(),
            <i className="font-serif">I</i>,
            '⌘I'
          )}
          {toggle(
            'Underline',
            state?.underline,
            () => editor?.chain().focus().toggleUnderline().run(),
            <u>U</u>,
            '⌘U'
          )}
          {toggle(
            'Struck through',
            state?.strike,
            () => editor?.chain().focus().toggleStrike().run(),
            <s>S</s>,
            '⌘⇧S'
          )}
          {toggle(
            'Highlight',
            state?.highlight,
            () => editor?.chain().focus().toggleHighlight().run(),
            <span className="bg-lv-accent-soft rounded-sm px-1">H</span>,
            '⌘⇧H'
          )}
          {toggle(
            'Link',
            state?.link,
            () =>
              state?.link
                ? editor?.chain().focus().unsetLink().run()
                : setLinking(editor?.getAttributes('link').href ?? 'https://'),
            <LinkIcon size={16} aria-hidden />,
            ''
          )}
          {toggle(
            'Bullet list',
            state?.bullets,
            () => editor?.chain().focus().toggleBulletList().run(),
            <BulletListIcon size={16} aria-hidden />,
            '⌘⇧8'
          )}
          {toggle(
            'Numbered list',
            state?.numbers,
            () => editor?.chain().focus().toggleOrderedList().run(),
            <NumberedListIcon size={16} aria-hidden />,
            '⌘⇧7'
          )}
          <select
            aria-label="Line style"
            className={select}
            value={state?.lineStyle ?? 'none'}
            disabled={disabled || !editor}
            onChange={(event) => {
              const style = event.target.value;
              editor
                ?.chain()
                .focus()
                .updateAttributes('paragraph', {
                  lineStyle: style === 'none' ? null : style,
                })
                .run();
            }}
          >
            {(['none', ...RICH_LINE_STYLES] as const).map((one) => (
              <option key={one} value={one}>
                {LINE_STYLE_LABELS[one]}
              </option>
            ))}
          </select>
          <select
            aria-label="Size"
            className={select}
            value={state?.size ?? 'none'}
            disabled={disabled || !editor}
            onChange={(event) =>
              setStyle({
                size: event.target.value === 'none' ? null : event.target.value,
              })
            }
          >
            {(['none', ...RICH_SIZES] as const).map((one) => (
              <option key={one} value={one}>
                {SIZE_LABELS[one]}
              </option>
            ))}
          </select>
          <select
            aria-label="Colour"
            className={select}
            value={state?.color ?? 'none'}
            disabled={disabled || !editor}
            onChange={(event) => {
              const picked = event.target.value;
              if (picked === 'own') return;
              setStyle({ color: picked === 'none' ? null : picked });
            }}
          >
            <option value="none">Words’ colour</option>
            {COLOUR_CHOICES.map(([hex, name]) => (
              <option key={hex} value={hex}>
                {name}
              </option>
            ))}
            {state?.color &&
            !COLOUR_CHOICES.some(([hex]) => hex === state.color) ? (
              <option value={state.color}>{state.color}</option>
            ) : null}
          </select>
          <input
            type="color"
            aria-label="Own colour"
            value={state?.color ?? mine}
            disabled={disabled || !editor}
            onChange={(event) => {
              setMine(event.target.value);
              setStyle({ color: editorColor(event.target.value) });
            }}
            className="h-app-control-sm rounded-app-sm border-lv-line w-9 cursor-pointer border bg-transparent p-0.5"
          />
          <div className="min-w-40">
            <FontPicker
              label="Font for these words"
              value={pickerChoice(state?.font)}
              own={own}
              used={page?.used ?? []}
              emptyLabel="The words’ own font"
              disabled={disabled || !editor || (full && !state?.font)}
              describedBy={full ? `${id}-fonts` : undefined}
              onChange={(choice) =>
                setStyle({ font: choice ? fontRef(choice, own) : null })
              }
            />
          </div>
          {full ? (
            <p id={`${id}-fonts`} className="text-lv-text-2 text-app-small m-0">
              This text uses {MAX_RICH_TEXT_FONTS} fonts, the most one text can,
              so its words stay easy to read.
            </p>
          ) : null}
        </div>
        {linking !== null ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const href = linking.trim();
              if (href)
                editor
                  ?.chain()
                  .focus()
                  .extendMarkRange('link')
                  .setLink({ href })
                  .run();
              setLinking(null);
            }}
          >
            <label
              htmlFor={`${id}-link`}
              className="text-app-small font-semibold"
            >
              Link to
            </label>
            <input
              id={`${id}-link`}
              className={cn(
                fieldBox,
                'h-app-control-sm text-app-small w-auto flex-1'
              )}
              value={linking}
              autoFocus
              inputMode="url"
              onChange={(event) => setLinking(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setLinking(null);
              }}
            />
            <button
              type="submit"
              className={buttonClasses('outline', undefined, 'sm')}
            >
              Add link
            </button>
            <button
              type="button"
              className={buttonClasses('quiet', undefined, 'sm')}
              onClick={() => setLinking(null)}
            >
              Cancel
            </button>
            <PagePicker
              pages={sitePages.pages}
              path={sitePages.path}
              onPick={(href) => setLinking(href)}
            />
          </form>
        ) : null}
        <EditorContent editor={editor} />
      </div>
    </FieldRow>
  );
}
