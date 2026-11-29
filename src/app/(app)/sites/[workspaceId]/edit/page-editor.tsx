'use client';

import {
  BlockFrame,
  EditMode,
  PreviewMode,
  type BlockDropPlace,
  type EditChange,
  type EditPick,
} from '@levuche/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ComputerIcon,
  EyeIcon,
  LinkIcon,
  PhoneIcon,
  PlusIcon,
  TabletIcon,
  TrashIcon,
} from '@/components/app-icons';
import { CreatorPage } from '@/components/creator-page';
import { IconButton } from '@/components/icon-button';
import { pageBlocks } from '@/components/page-blocks';
import {
  PictureUploads,
  SettingsFields,
  type UploadPicture,
} from '@/components/settings-fields';
import { blockPanel, EDITOR_BLOCKS, readyProps } from '@/lib/blocks';
import { buttonClasses } from '@/lib/button';
import type { Block } from '@/lib/db';
import { pathsUp, readAt, setAt } from '@/lib/edit-paths';
import type { PageFrame } from '@/lib/page-layout';
import { linkChoices, linkFromPaste, type LinkChoice } from '@/lib/paste-link';
import { pictureSide } from '@/lib/pictures';
import { NotAPicture, shrinkPicture } from '@/lib/shrink-picture';
import {
  addBlock,
  type EditResult,
  moveBlock,
  removeBlock,
  saveBlock,
  startPictureUpload,
} from './actions';
import { isTextField, LinkMenu, PastedNotice, pastedText } from './link-menu';

/** How long typing has to stop before a block is saved. */
const SAVE_AFTER_MS = 700;

const NOT_A_PICTURE =
  'This picture couldn’t be opened. Use a JPEG, PNG or WebP picture.';
const UPLOAD_FAILED =
  'The picture didn’t upload. Check your connection and try again.';

/**
 * Uploads a picture for a field (#24): shrunk in the browser to the size
 * the field shows it, then sent to an address the server gives for it.
 */
function pictureUploader(workspaceId: string): UploadPicture {
  return async (file, field) => {
    let picture: Blob;
    try {
      picture = await shrinkPicture(file, pictureSide(field));
    } catch (error) {
      if (error instanceof NotAPicture) return { error: NOT_A_PICTURE };
      throw error;
    }
    const started = await startPictureUpload(workspaceId, {
      type: picture.type,
      bytes: picture.size,
    });
    if ('error' in started) return { error: started.error };
    try {
      const response = await fetch(started.ok.address, {
        method: 'PUT',
        body: picture,
        headers: { 'Content-Type': picture.type },
      });
      const answer = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (answer.url) return { url: answer.url };
      return { error: answer.error ?? UPLOAD_FAILED };
    } catch {
      return { error: UPLOAD_FAILED };
    }
  };
}

/** The preview's width on each screen; the grid lays itself out to fit. */
const SCREENS = {
  phone: { label: 'Phone', width: 390, icon: PhoneIcon },
  tablet: { label: 'Tablet', width: 820, icon: TabletIcon },
  desktop: { label: 'Computer', width: 1200, icon: ComputerIcon },
} as const;
type Screen = keyof typeof SCREENS;

/**
 * The frame's own words, apart from "Add a block below": the panel's menu is
 * already "Add a block", and the two would read alike.
 */
const FRAME_LABELS = { add: 'Insert a block below' };

type SaveState =
  { kind: 'saved' } | { kind: 'saving' } | { kind: 'error'; message: string };

/** What the last pasted link did, for the note that can take it back. */
type Pasted =
  | {
      kind: 'added';
      id: string;
      label: string;
      /** The first setting it still needs, by name and label. */
      needs?: { name: string; label: string };
    }
  | { kind: 'removed'; label: string };

/** The menu of blocks a pasted link can become, while it's open. */
type OpenLinkMenu = {
  /** A new one for each paste, so the menu opens fresh. */
  id: number;
  link: string;
  choices: LinkChoice[];
  /** Where the keyboard was, to give it back when the menu closes. */
  from: HTMLElement | null;
};

/** How long "Removed" stays, once Undo has done its work. */
const REMOVED_NOTE_MS = 5000;

/**
 * The page editor (#20): the page's blocks in reading order, the selected
 * block's settings, and the page as visitors will see it on a phone, a
 * tablet or a computer. Every change saves itself as the draft; nothing
 * goes live until the site is published.
 */
export function PageEditor({
  workspaceId,
  pageId,
  frame,
  initialBlocks,
  initialSelected,
  readOnly,
}: {
  workspaceId: string;
  pageId: string;
  frame: PageFrame;
  initialBlocks: Block[];
  /** The block to open with, when it's on the page. */
  initialSelected?: string;
  readOnly: boolean;
}) {
  const [uploadPicture] = useState(() => pictureUploader(workspaceId));
  const [blocks, setBlocks] = useState(initialBlocks);
  const [selected, setSelected] = useState<string | null>(
    initialBlocks.find((b) => b.id === initialSelected)?.id ??
      initialBlocks[0]?.id ??
      null
  );
  const [screen, setScreen] = useState<Screen>('phone');
  const [save, setSave] = useState<SaveState>({ kind: 'saved' });
  const [adding, setAdding] = useState<string>(EDITOR_BLOCKS[0]);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  /** The block asking "Remove it?" on the page, from its frame. */
  const [deleting, setDeleting] = useState<string | null>(null);
  /** The block whose "Add a block below" menu is open on the page. */
  const [addingAfter, setAddingAfter] = useState<string | null>(null);
  /** A pasted link's choices (#12), and what the last one added. */
  const [linkMenu, setLinkMenu] = useState<OpenLinkMenu | null>(null);
  const [pasted, setPasted] = useState<Pasted | null>(null);
  const [linkField, setLinkField] = useState('');
  const [linkFieldError, setLinkFieldError] = useState(false);
  const menus = useRef(0);
  const linkFieldRef = useRef<HTMLInputElement>(null);
  /**
   * A setting picked on the page, to bring the settings panel to ('' for
   * the panel itself), and a count that asks for it once it's drawn.
   */
  const showSetting = useRef<string | null>(null);
  const [asked, setAsked] = useState(0);
  const settingsRef = useRef<HTMLElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pending = useRef(0);

  /** Runs a save, keeping the status line true while any is in flight. */
  const run = useCallback(async <T,>(work: Promise<EditResult<T>>) => {
    pending.current += 1;
    setSave({ kind: 'saving' });
    try {
      const result = await work;
      if ('error' in result) {
        setSave({ kind: 'error', message: result.error });
        return null;
      }
      if (pending.current === 1) setSave({ kind: 'saved' });
      return result.ok;
    } catch {
      setSave({
        kind: 'error',
        message: 'Your last change didn’t save. Check your connection.',
      });
      return null;
    } finally {
      pending.current -= 1;
    }
  }, []);

  // Warn before leaving with a change still waiting to save.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (timers.current.size > 0 || pending.current > 0)
        event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const change = (block: Block, props: Record<string, unknown>) => {
    setBlocks((all) =>
      all.map((b) => (b.id === block.id ? { ...b, props } : b))
    );
    setSave({ kind: 'saving' });
    const waiting = timers.current.get(block.id);
    if (waiting) clearTimeout(waiting);
    timers.current.set(
      block.id,
      setTimeout(() => {
        timers.current.delete(block.id);
        void run(saveBlock(workspaceId, block.id, block.type, props));
      }, SAVE_AFTER_MS)
    );
  };

  /**
   * Adds a block of `type`, with `props` when it's a copy or comes from a
   * pasted link, at the end of the page or right after the block `after`.
   * Gives back the new block, or null when it wasn't added.
   */
  const addAt = async (
    type: string,
    after?: string,
    props?: Record<string, unknown>
  ): Promise<Block | null> => {
    const block = await run(addBlock(workspaceId, pageId, type));
    if (!block) return null;
    const made = props ? { ...block, props } : block;
    const at = after ? blocks.findIndex((b) => b.id === after) + 1 : -1;
    setBlocks((all) => {
      if (at <= 0) return [...all, made];
      const next = [...all];
      next.splice(at, 0, made);
      return next;
    });
    setSelected(block.id);
    if (props) await run(saveBlock(workspaceId, block.id, type, props));
    if (at > 0) await run(moveBlock(workspaceId, block.id, at));
    return made;
  };

  const add = () => addAt(adding);

  /** Takes a block off the page; true once it's gone. */
  const remove = async (id: string) => {
    const waiting = timers.current.get(id);
    if (waiting) clearTimeout(waiting);
    timers.current.delete(id);
    setConfirmRemove(null);
    setDeleting(null);
    setAddingAfter((current) => (current === id ? null : current));
    if (!(await run(removeBlock(workspaceId, id)))) return false;
    setBlocks((all) => all.filter((b) => b.id !== id));
    setSelected((current) => (current === id ? null : current));
    return true;
  };

  /**
   * Adds the block a pasted link becomes (#12), right after the selected
   * block (at the end when none is), filled in with the link. The grid
   * places it on every screen as it places any block (page-layout.ts).
   */
  const addFromLink = async (choice: LinkChoice) => {
    setLinkMenu(null);
    const after = blocks.some((b) => b.id === selected)
      ? (selected ?? undefined)
      : undefined;
    const block = await addAt(choice.type, after, choice.props);
    if (!block) return;
    const missing = new Set(readyProps(choice.type, choice.props).missing);
    const needs = blockPanel(choice.type)?.settings.find((field) =>
      missing.has(field.label)
    );
    setPasted({
      kind: 'added',
      id: block.id,
      label: blockPanel(choice.type)?.label ?? choice.label,
      needs: needs && { name: needs.name, label: needs.label },
    });
  };

  /**
   * Text pasted into the editor: a link adds its block, or opens the menu
   * when more than one block fits. False when the text isn't a link, so
   * the paste goes on as usual.
   */
  const pasteLink = (text: string, from: HTMLElement | null) => {
    const choices = linkChoices(text);
    if (choices.length === 0) return false;
    if (choices.length === 1) {
      void addFromLink(choices[0]);
    } else {
      setPasted(null);
      menus.current += 1;
      setLinkMenu({
        id: menus.current,
        link: linkFromPaste(text) ?? text.trim(),
        choices,
        from,
      });
    }
    return true;
  };

  // A pasted block removed some other way has nothing left to undo.
  const pastedNote =
    pasted?.kind === 'added' && !blocks.some((b) => b.id === pasted.id)
      ? null
      : pasted;

  /** Takes the pasted block off the page again. */
  const undoPaste = async () => {
    if (pastedNote?.kind !== 'added') return;
    const { id, label } = pastedNote;
    if (await remove(id)) setPasted({ kind: 'removed', label });
  };

  // The latest handlers, for the listeners below, which are set up once.
  const latest = useRef({ pasteLink, undoPaste, pasted, linkMenu });
  useEffect(() => {
    latest.current = { pasteLink, undoPaste, pasted: pastedNote, linkMenu };
  });

  /** Closes the menu and gives the keyboard back to where it was. */
  const closeLinkMenu = useCallback(() => {
    const from = latest.current.linkMenu?.from;
    setLinkMenu(null);
    if (from?.isConnected) from.focus({ preventScroll: true });
  }, []);

  // A link pasted anywhere in the editor, outside a text field, adds its
  // block; Ctrl+Z (Cmd+Z on a Mac) right after takes it back.
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isTextField(event.target)) return;
      const from =
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
          ? document.activeElement
          : null;
      if (latest.current.pasteLink(pastedText(event.clipboardData), from))
        event.preventDefault();
    };
    const onKey = (event: KeyboardEvent) => {
      const { pasted: last, linkMenu: open } = latest.current;
      if (
        last?.kind === 'added' &&
        !open &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z' &&
        !isTextField(event.target)
      ) {
        event.preventDefault();
        void latest.current.undoPaste();
      }
    };
    document.addEventListener('paste', onPaste);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('keydown', onKey);
    };
  }, [readOnly]);

  // "Removed" goes by itself; "Added" stays while Undo can still be used.
  useEffect(() => {
    if (pasted?.kind !== 'removed') return;
    const timer = setTimeout(() => setPasted(null), REMOVED_NOTE_MS);
    return () => clearTimeout(timer);
  }, [pasted]);

  /** The "Paste a link" field: a link pasted or typed there adds its block. */
  const submitLinkField = () => {
    if (pasteLink(linkField, linkFieldRef.current)) {
      setLinkField('');
      setLinkFieldError(false);
    } else {
      setLinkFieldError(true);
    }
  };

  /** Puts block `id` at `to` in the page's reading order, and saves it. */
  const place = (id: string, to: number) => {
    const from = blocks.findIndex((b) => b.id === id);
    if (from < 0 || to < 0 || to >= blocks.length || to === from) return;
    const next = blocks.filter((b) => b.id !== id);
    next.splice(to, 0, blocks[from]);
    setBlocks(next);
    void run(moveBlock(workspaceId, id, to));
  };

  const move = (id: string, by: -1 | 1) =>
    place(id, blocks.findIndex((b) => b.id === id) + by);

  /** Block `from`, dragged onto `onto`, goes before or after it. */
  const drop = (from: string, onto: string, where: BlockDropPlace) => {
    const others = blocks.filter((b) => b.id !== from);
    const at = others.findIndex((b) => b.id === onto);
    if (at < 0) return;
    place(from, where === 'after' ? at + 1 : at);
  };

  /** A copy of `block`, with what it says now, right after it. */
  const duplicate = (block: Block) => {
    const waiting = timers.current.get(block.id);
    if (waiting) {
      // Save the original first, so the two don't differ.
      clearTimeout(waiting);
      timers.current.delete(block.id);
      void run(saveBlock(workspaceId, block.id, block.type, block.props));
    }
    void addAt(block.type, block.id, block.props);
  };

  /** Words typed on the page itself, saved like any other change. */
  const edited = ({ block: id, path, value }: EditChange) => {
    const block = blocks.find((b) => b.id === id);
    if (block) change(block, setAt(block.props, path, value));
  };

  /** A link, picture or other part picked on the page: open its field. */
  const picked = ({ block: id, path }: EditPick) => {
    setSelected(id);
    showSetting.current = path;
    setAsked((n) => n + 1);
  };

  const showSettings = (id: string) => {
    setSelected(id);
    showSetting.current = '';
    setAsked((n) => n + 1);
  };

  // Once the picked block's panel is drawn, bring its field into view and
  // give it the keyboard: the nearest field the setting has, or the panel.
  useEffect(() => {
    const path = showSetting.current;
    showSetting.current = null;
    const panel = settingsRef.current;
    if (path === null || !panel) return;
    const field = path
      ? pathsUp(path)
          .map((path) =>
            panel.querySelector<HTMLElement>(
              `[data-setting="${CSS.escape(path)}"]`
            )
          )
          .find(Boolean)
      : null;
    const control = field?.querySelector<HTMLElement>(
      'input:not([type="file"]), textarea, select, button'
    );
    const target = control ?? panel.querySelector<HTMLElement>('h2');
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  }, [asked]);

  const current = blocks.find((b) => b.id === selected);
  const panel = current && blockPanel(current.type);

  const drawn = pageBlocks(blocks, ({ id, missing }) => (
    <button
      type="button"
      onClick={() => setSelected(id)}
      className="border-site-border text-site-text-2 rounded-tile w-full cursor-pointer border-2 border-dashed bg-transparent p-4 text-start font-[inherit]"
    >
      <span className="text-site-text block font-semibold">
        {blockPanel(blocks.find((b) => b.id === id)?.type ?? '')?.label}
      </span>
      Add {missing.join(' and ').toLowerCase()} to show this block.
    </button>
  ));

  // Each block in the frame that gives it its buttons on the page. The
  // blocks themselves have none: the frame only reports what was pressed,
  // and the functions above change the page and save it.
  const preview = drawn.map((shown) => {
    const i = blocks.findIndex((b) => b.id === shown.id);
    const block = blocks[i];
    const name = blockPanel(block.type)?.label ?? block.type;
    return {
      ...shown,
      children: (
        <BlockFrame
          id={block.id}
          label={name}
          selected={block.id === selected}
          first={i === 0}
          last={i === blocks.length - 1}
          onSelect={setSelected}
          labels={FRAME_LABELS}
          {...(readOnly
            ? {}
            : {
                onMove: (by: -1 | 1) => move(block.id, by),
                onDrop: (from: string, where: BlockDropPlace) =>
                  drop(from, block.id, where),
                onDuplicate: () => duplicate(block),
                onSettings: () => showSettings(block.id),
                onDelete: () => setDeleting(block.id),
                onAdd: () =>
                  setAddingAfter((open) =>
                    open === block.id ? null : block.id
                  ),
              })}
        >
          {shown.children}
          {!readOnly && deleting === block.id ? (
            <div
              role="group"
              aria-label={`Remove ${name}?`}
              className="border-lv-border bg-lv-card text-lv-text rounded-tile text-small mt-3 flex flex-wrap items-center gap-2 border-2 p-3 font-sans"
            >
              <span className="flex-1 font-semibold">Remove {name}?</span>
              <button
                type="button"
                className={buttonClasses('danger', 'px-3')}
                onClick={() => remove(block.id)}
              >
                Remove
              </button>
              <button
                type="button"
                className={buttonClasses('quiet', 'px-3')}
                onClick={() => setDeleting(null)}
              >
                Keep
              </button>
            </div>
          ) : null}
          {!readOnly && addingAfter === block.id ? (
            <div
              role="group"
              aria-label={`Blocks to insert after ${name}`}
              className="border-lv-border bg-lv-card text-lv-text rounded-tile text-small mt-6 flex flex-wrap items-center gap-2 border-2 p-3 font-sans"
            >
              <span className="w-full font-semibold">Insert a block here</span>
              {EDITOR_BLOCKS.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={buttonClasses('outline', 'px-3')}
                  onClick={() => {
                    setAddingAfter(null);
                    void addAt(type, block.id);
                  }}
                >
                  {blockPanel(type)?.label}
                </button>
              ))}
              <button
                type="button"
                className={buttonClasses('quiet', 'px-3')}
                onClick={() => setAddingAfter(null)}
              >
                Cancel
              </button>
            </div>
          ) : null}
        </BlockFrame>
      ),
    };
  });

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
      <section
        aria-labelledby="editor-blocks"
        className="flex w-full flex-col gap-4 lg:max-w-md xl:max-w-lg"
      >
        <div className="min-h-control flex flex-wrap items-center justify-between gap-2">
          <h2 id="editor-blocks" className="text-lead m-0 font-bold">
            Blocks
          </h2>
          <div className="flex items-center gap-2">
            <p
              role="status"
              data-save={save.kind}
              className={
                save.kind === 'error'
                  ? 'text-lv-danger text-small m-0 font-semibold'
                  : 'text-lv-text-2 text-small m-0 flex items-center gap-1.5'
              }
            >
              {save.kind === 'saved' && !readOnly ? (
                <span
                  aria-hidden
                  className="bg-lv-success inline-block size-2 rounded-full"
                />
              ) : null}
              {readOnly
                ? 'You can look, but not change this page.'
                : save.kind === 'saving'
                  ? 'Saving…'
                  : save.kind === 'error'
                    ? save.message
                    : 'All changes saved.'}
            </p>
            <a
              href="#editor-preview"
              className={buttonClasses('outline', 'px-3 lg:hidden')}
            >
              <EyeIcon />
              See preview
            </a>
          </div>
        </div>

        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {blocks.map((block, i) => {
            const info = blockPanel(block.type);
            const name = info?.label ?? block.type;
            const chosen = block.id === selected;
            return (
              <li
                key={block.id}
                data-editor-block={block.type}
                className={`rounded-tile flex flex-wrap items-center gap-1 border-2 p-1.5 transition-colors ${
                  chosen
                    ? 'border-lv-primary bg-lv-surface-2'
                    : 'border-lv-border bg-lv-card hover:border-lv-link'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={chosen}
                  className="text-lv-text min-h-control flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg bg-transparent px-2 text-start font-[inherit] font-semibold"
                  onClick={() => setSelected(block.id)}
                >
                  <span
                    aria-hidden
                    className={`text-small grid size-6 shrink-0 place-items-center rounded-full font-bold ${
                      chosen
                        ? 'bg-lv-primary text-lv-on-primary'
                        : 'bg-lv-surface-2 text-lv-text-2'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="truncate">{name}</span>
                </button>
                {readOnly ? null : confirmRemove === block.id ? (
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="text-body px-1">Remove {name}?</span>
                    <button
                      type="button"
                      className={buttonClasses('danger', 'px-3')}
                      onClick={() => remove(block.id)}
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      className={buttonClasses('quiet', 'px-3')}
                      onClick={() => setConfirmRemove(null)}
                    >
                      Keep
                    </button>
                  </span>
                ) : (
                  <span className="flex items-center">
                    <IconButton
                      label={`Move ${name} up`}
                      tip="Move up"
                      icon={<ArrowUpIcon />}
                      disabled={i === 0}
                      onClick={() => move(block.id, -1)}
                    />
                    <IconButton
                      label={`Move ${name} down`}
                      tip="Move down"
                      icon={<ArrowDownIcon />}
                      disabled={i === blocks.length - 1}
                      onClick={() => move(block.id, 1)}
                    />
                    <IconButton
                      label={`Remove ${name}`}
                      tip="Remove"
                      align="end"
                      icon={<TrashIcon />}
                      className="hover:text-lv-danger"
                      onClick={() => setConfirmRemove(block.id)}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {blocks.length === 0 ? (
          <p className="text-lv-text-2 m-0">
            Your page is empty. Add a block to start.
          </p>
        ) : null}

        {readOnly ? null : (
          <div className="border-lv-border rounded-tile flex flex-wrap items-end gap-2 border-2 border-dashed p-3">
            <div className="flex min-w-48 flex-1 flex-col gap-1.5">
              <label htmlFor="add-block" className="text-body font-semibold">
                Add a block
              </label>
              <select
                id="add-block"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                className="min-h-control border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link rounded-tile sm:text-body w-full cursor-pointer border-2 px-3 text-base transition-colors"
              >
                {EDITOR_BLOCKS.map((type) => (
                  <option key={type} value={type}>
                    {blockPanel(type)?.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className={buttonClasses('primary')}
              onClick={add}
            >
              <PlusIcon />
              Add
            </button>
            <form
              noValidate
              className="flex w-full flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                submitLinkField();
              }}
            >
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <label htmlFor="paste-link" className="font-semibold">
                  Or paste a link
                </label>
                <input
                  ref={linkFieldRef}
                  id="paste-link"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://"
                  value={linkField}
                  aria-invalid={linkFieldError || undefined}
                  aria-describedby="paste-link-help"
                  onChange={(event) => {
                    setLinkField(event.target.value);
                    setLinkFieldError(false);
                  }}
                  onPaste={(event) => {
                    const text = pastedText(event.clipboardData);
                    if (pasteLink(text, event.currentTarget)) {
                      event.preventDefault();
                      setLinkField('');
                      setLinkFieldError(false);
                    }
                  }}
                  className="min-h-control border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link aria-invalid:border-lv-danger rounded-tile sm:text-body w-full border-2 px-3 text-base transition-colors"
                />
              </div>
              <button type="submit" className={buttonClasses('outline')}>
                <LinkIcon />
                Add from link
              </button>
              <p
                id="paste-link-help"
                role={linkFieldError ? 'alert' : undefined}
                className={
                  linkFieldError
                    ? 'text-lv-danger text-small m-0 w-full font-semibold'
                    : 'text-lv-text-2 text-small m-0 w-full'
                }
              >
                {linkFieldError
                  ? 'That isn’t a full link. Paste one that starts with https://.'
                  : 'A video, song, profile or any page. You can also paste a link anywhere on this screen.'}
              </p>
            </form>
          </div>
        )}

        {current && panel ? (
          <section
            ref={settingsRef}
            aria-labelledby="editor-settings"
            className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-4 border-2"
          >
            <h2
              id="editor-settings"
              tabIndex={-1}
              className="text-lead m-0 font-bold"
            >
              {panel.label}
            </h2>
            <PictureUploads.Provider value={uploadPicture}>
              <SettingsFields
                fields={panel.settings}
                values={current.props}
                disabled={readOnly}
                onChange={(props) => change(current, props)}
              />
            </PictureUploads.Provider>
            <details className="group/look border-lv-border flex flex-col gap-4 border-t-2 pt-3">
              <summary className="hover:text-lv-link flex cursor-pointer list-none items-center justify-between gap-2 font-semibold transition-colors [&::-webkit-details-marker]:hidden">
                Look
                <ArrowDownIcon className="transition-transform group-open/look:rotate-180 motion-reduce:transition-none" />
              </summary>
              <div className="pt-4">
                <SettingsFields
                  fields={panel.look}
                  values={current.props}
                  disabled={readOnly}
                  unsetLabel="As the block has it"
                  onChange={(props) => change(current, props)}
                />
              </div>
            </details>
          </section>
        ) : null}
      </section>

      <section
        aria-labelledby="editor-preview"
        className="flex min-w-0 flex-1 scroll-mt-4 flex-col gap-4 lg:sticky lg:top-4"
      >
        <div className="min-h-control flex flex-wrap items-center justify-between gap-2">
          <h2
            id="editor-preview"
            className="text-lead m-0 scroll-mt-4 font-bold"
          >
            Preview
          </h2>
          <div
            role="group"
            aria-label="Screen"
            className="border-lv-border bg-lv-card flex gap-0.5 rounded-full border-2 p-0.5"
          >
            {(Object.keys(SCREENS) as Screen[]).map((key) => {
              const Icon = SCREENS[key].icon;
              return (
                <IconButton
                  key={key}
                  label={SCREENS[key].label}
                  aria-pressed={screen === key}
                  look={screen === key ? 'primary' : 'quiet'}
                  side="bottom"
                  align={key === 'desktop' ? 'end' : 'center'}
                  className="border-0 shadow-none hover:shadow-none"
                  icon={<Icon />}
                  onClick={() => setScreen(key)}
                />
              );
            })}
          </div>
        </div>
        <div className="bg-lv-surface border-lv-border rounded-card border-2 p-2 sm:p-4">
          <div
            data-preview-screen={screen}
            className="bg-lv-bg rounded-card mx-auto w-full overflow-x-auto text-base shadow-sm transition-[max-width] duration-200 motion-reduce:transition-none lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"
            style={{ maxWidth: SCREENS[screen].width }}
          >
            {readOnly ? (
              <PreviewMode>
                <CreatorPage blocks={preview} frame={frame} preview />
              </PreviewMode>
            ) : (
              // Words are typed on the page itself; a link, picture or other
              // setting picked there opens its field in the panel.
              <EditMode
                onEdit={edited}
                onPick={picked}
                readValue={({ block: id, path }) => {
                  const value = readAt(
                    blocks.find((b) => b.id === id)?.props ?? {},
                    path
                  );
                  return typeof value === 'string' ? value : undefined;
                }}
              >
                <CreatorPage blocks={preview} frame={frame} preview />
              </EditMode>
            )}
          </div>
        </div>
      </section>

      {readOnly ? null : (
        <>
          {linkMenu ? (
            <LinkMenu
              key={linkMenu.id}
              link={linkMenu.link}
              choices={linkMenu.choices}
              onPick={(choice) => {
                void addFromLink(choice);
                closeLinkMenu();
              }}
              onClose={closeLinkMenu}
            />
          ) : null}
          <PastedNotice
            onDismiss={() => setPasted(null)}
            actions={
              pastedNote?.kind === 'added' ? (
                <>
                  {pastedNote.needs ? (
                    <button
                      type="button"
                      className={buttonClasses('quiet', 'px-3')}
                      onClick={() => {
                        setSelected(pastedNote.id);
                        showSetting.current = pastedNote.needs?.name ?? '';
                        setAsked((n) => n + 1);
                      }}
                    >
                      Add {pastedNote.needs.label.toLowerCase()}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Undo adding ${pastedNote.label}`}
                    className={buttonClasses('outline', 'px-3')}
                    onClick={() => void undoPaste()}
                  >
                    Undo
                  </button>
                </>
              ) : null
            }
          >
            {linkMenu
              ? null
              : pastedNote?.kind === 'added'
                ? `Added ${pastedNote.label}.`
                : pastedNote?.kind === 'removed'
                  ? `Removed ${pastedNote.label}.`
                  : null}
          </PastedNotice>
        </>
      )}
    </div>
  );
}
