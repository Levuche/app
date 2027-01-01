/*
 * What a lesson's text box knows beside plain words (lesson-doc.ts): quotes,
 * boxed remarks, code and tables. Small nodes on the editor we have; tables
 * are ProseMirror's own, which comes with it.
 */
import { Extension, Mark, mergeAttributes, Node } from '@tiptap/core';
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
import { Placeholder, UndoRedo } from '@tiptap/extensions';
import { goToNextCell, tableEditing } from '@tiptap/pm/tables';
import { CALLOUTS } from '@/lib/courses/builder/lesson-doc';
import { COURSE_WORDS } from '@/lib/courses-copy';

const Heading = Node.create({
  name: 'heading',
  content: 'inline*',
  group: 'block',
  defining: true,
  addAttributes() {
    return { level: { default: 2, rendered: false } };
  },
  // A page's own first title is a heading here too.
  parseHTML() {
    return [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      attrs: { level: level > 2 ? 3 : 2 },
    }));
  },
  // The screen has an h2 and an h3 above it.
  renderHTML({ node, HTMLAttributes }) {
    return [node.attrs.level === 3 ? 'h5' : 'h4', HTMLAttributes, 0];
  },
});

const Quote = Node.create({
  name: 'quote',
  content: 'paragraph+',
  group: 'block',
  defining: true,
  parseHTML() {
    return [{ tag: 'blockquote' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['blockquote', HTMLAttributes, 0];
  },
});

const Callout = Node.create({
  name: 'callout',
  content: 'paragraph+',
  group: 'block',
  defining: true,
  addAttributes() {
    return {
      tone: {
        default: 'note',
        parseHTML: (element) =>
          CALLOUTS.find((one) => one === element.dataset.callout) ?? 'note',
        renderHTML: (attrs) => ({ 'data-callout': attrs.tone as string }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', HTMLAttributes, 0];
  },
});

const CodeBlock = Node.create({
  name: 'codeBlock',
  content: 'text*',
  marks: '',
  group: 'block',
  code: true,
  defining: true,
  addAttributes() {
    return { language: { default: null, rendered: false } };
  },
  parseHTML() {
    return [{ tag: 'pre', preserveWhitespace: 'full' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'pre',
      mergeAttributes(HTMLAttributes, { dir: 'ltr' }),
      ['code', 0],
    ];
  },
});

const Code = Mark.create({
  name: 'code',
  excludes: '_',
  code: true,
  exitable: true,
  parseHTML() {
    return [{ tag: 'code' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['code', HTMLAttributes, 0];
  },
});

const cellAttributes = () => ({
  colspan: { default: 1 },
  rowspan: { default: 1 },
  colwidth: { default: null, rendered: false },
  align: {
    default: 'start',
    parseHTML: (element: HTMLElement) =>
      ({ center: 'center', right: 'end', end: 'end' })[
        element.style.textAlign || element.getAttribute('align') || ''
      ] ?? 'start',
    renderHTML: (attrs: Record<string, unknown>) =>
      attrs.align === 'start' ? {} : { style: `text-align: ${attrs.align}` },
  },
});
const Table = Node.create({
  name: 'table',
  content: 'tableRow+',
  group: 'block',
  isolating: true,
  parseHTML() {
    return [{ tag: 'table' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      { 'data-table': '', class: 'overflow-x-auto' },
      ['table', HTMLAttributes, ['tbody', 0]],
    ];
  },
  addProseMirrorPlugins() {
    return [tableEditing()];
  },
  addKeyboardShortcuts() {
    const go = (way: 1 | -1) => () =>
      // In the last cell Tab goes on to the next thing on the screen.
      goToNextCell(way)(this.editor.state, this.editor.view.dispatch);
    return { Tab: go(1), 'Shift-Tab': go(-1) };
  },
});
const TableRow = Node.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)*',
  parseHTML() {
    return [{ tag: 'tr' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['tr', HTMLAttributes, 0];
  },
});
const TableCell = Node.create({
  name: 'tableCell',
  content: 'paragraph+',
  isolating: true,
  addAttributes: cellAttributes,
  parseHTML() {
    return [{ tag: 'td' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['td', HTMLAttributes, 0];
  },
});
const TableHeader = Node.create({
  name: 'tableHeader',
  content: 'paragraph+',
  isolating: true,
  addAttributes: cellAttributes,
  parseHTML() {
    return [{ tag: 'th' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['th', HTMLAttributes, 0];
  },
});

/** How ProseMirror's tables know which node is which. */
const ROLES: Record<string, string> = {
  table: 'table',
  tableRow: 'row',
  tableCell: 'cell',
  tableHeader: 'header_cell',
};
const TableRoles = Extension.create({
  name: 'tableRoles',
  extendNodeSchema(extension) {
    const role = ROLES[extension.name];
    return role ? { tableRole: role } : {};
  },
});

/** One list for every box: with a new one each time Tiptap starts again. */
export const TEXT_NODES = [
  Document,
  Paragraph,
  Text,
  HardBreak,
  Bold,
  Italic,
  Strike,
  Underline,
  Highlight,
  Code,
  Link.configure({
    openOnClick: false,
    autolink: false,
    protocols: ['mailto', 'tel'],
    HTMLAttributes: { rel: null, target: null },
  }),
  BulletList,
  OrderedList,
  // One level: a list in a list isn't kept, so it can't be made.
  ListItem.extend({ content: 'paragraph' }),
  Heading,
  Quote,
  Callout,
  CodeBlock,
  Table,
  TableRow,
  TableHeader,
  TableCell,
  TableRoles,
  UndoRedo,
  Placeholder.configure({
    placeholder: COURSE_WORDS.lesson.textStart,
    showOnlyWhenEditable: true,
  }),
];
