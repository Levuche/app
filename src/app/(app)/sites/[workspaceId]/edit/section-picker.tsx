'use client';

import type { BlockGroup } from '@levuche/ui';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftIcon,
  CardIcon,
  ChatIcon,
  CodeIcon,
  LinkIcon,
  LockIcon,
  PictureIcon,
  PinIcon,
  RssIcon,
  SearchIcon,
  StarIcon,
  TextIcon,
  UserIcon,
} from '@/components/app-icons';
import type { EditorBlockType, SellingBlockType } from '@/lib/blocks';
import { packLockLine, packNote, type PackShown } from '@/lib/packs';
import {
  canAdd,
  findSections,
  PACK_NAMES,
  type PaidPack,
  packSections,
  shownGroups,
  type SectionChoice,
} from '@/lib/section-menu';
import { CREATOR_SELLING_WORDS, SECTION_PACK_WORDS } from '@/lib/selling-copy';

/**
 * A stand-in for each section's picture, by group, until the panel shows a
 * small drawing of the section itself (`data-section-preview`).
 */
const GROUP_ICONS: Partial<Record<BlockGroup, ReactNode>> = {
  profile: <UserIcon size={22} />,
  links: <LinkIcon size={22} />,
  offers: <CardIcon size={22} />,
  selling: <CardIcon size={22} />,
  media: <PictureIcon size={22} />,
  text: <TextIcon size={22} />,
  trust: <StarIcon size={22} />,
  forms: <ChatIcon size={22} />,
  feeds: <RssIcon size={22} />,
  developer: <CodeIcon size={22} />,
  page: <PinIcon size={22} />,
};

const count = (n: number) => (n === 1 ? '1 section' : `${n} sections`);

/**
 * The list half of the "Add a section" sidebar: a search box, the groups as
 * buttons that narrow the list, and every section, each with its name, what
 * it's for and a place for its picture. Picking one the panel adds calls
 * `onPick`; the editor adds it and opens it. Sections in a paid pack show a
 * lock with the pack's name and its price for this page, from Buildbase
 * (PackLockFlow, #196); picking one says what's in its pack and where to
 * buy it, in Settings > Section packs (`packsHref`). Adding them comes with
 * #197. `selling` (sellingVisible, #186) lists the selling sections too,
 * which say they come next when picked.
 */
export function SectionPicker({
  onPick,
  selling = false,
  packs = [],
  packsHref,
}: {
  onPick: (type: EditorBlockType | SellingBlockType) => void;
  selling?: boolean;
  /** Each paid pack, owned or not, with its price (packsShown). */
  packs?: readonly PackShown[];
  /** Settings > Section packs, where a pack is bought. */
  packsHref?: string;
}) {
  // A pack as Buildbase gave it, or its name alone while that isn't known.
  const packOf = (pack: PaidPack): PackShown =>
    packs.find((one) => one.pack === pack) ?? {
      pack,
      name: PACK_NAMES[pack],
      owned: false,
      price: null,
      notForSale: true,
    };
  const id = useId();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<BlockGroup | null>(null);
  const [locked, setLocked] = useState<SectionChoice | null>(null);
  const lastLocked = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const found = findSections(query, group ?? undefined, { selling });
  const searching = query.trim() !== '';
  const groups = shownGroups({ selling });
  const groupLabel = groups.find((g) => g.id === group)?.label;

  // Opening a locked section's note moves focus to its name; going back
  // returns it to the section's row.
  useEffect(() => {
    const at = root.current;
    if (!at) return;
    if (locked)
      at.querySelector<HTMLElement>('[data-section-note] h3')?.focus();
    else if (lastLocked.current)
      at.querySelector<HTMLElement>(
        `[data-section="${lastLocked.current}"]`
      )?.focus();
  }, [locked]);

  if (locked?.soon) {
    return (
      <div
        ref={root}
        className="flex flex-col gap-4 pt-1"
        data-section-picker
        data-section-note={locked.type}
      >
        <button
          type="button"
          onClick={() => setLocked(null)}
          className="text-lv-link text-app-small inline-flex min-h-10 cursor-pointer items-center gap-1.5 self-start border-0 bg-transparent p-0 font-[inherit] font-semibold"
        >
          <ArrowLeftIcon /> Back to sections
        </button>
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="bg-lv-surface-2 text-lv-text-2 rounded-app-md grid h-12 w-16 shrink-0 place-items-center"
          >
            {GROUP_ICONS[locked.group]}
          </span>
          <h3
            tabIndex={-1}
            className="text-app-heading m-0 font-semibold outline-none"
          >
            {locked.label}
          </h3>
        </div>
        <p className="m-0">{locked.hint}.</p>
        <p className="text-lv-text-2 m-0">
          {CREATOR_SELLING_WORDS.section.comesNext}
        </p>
      </div>
    );
  }

  if (locked?.pack) {
    const shown = packOf(locked.pack);
    const pack = shown.name;
    const names = packSections(locked.pack);
    return (
      <div
        ref={root}
        className="flex flex-col gap-4 pt-1"
        data-section-picker
        data-section-note={locked.type}
      >
        <button
          type="button"
          onClick={() => setLocked(null)}
          className="text-lv-link text-app-small inline-flex min-h-10 cursor-pointer items-center gap-1.5 self-start border-0 bg-transparent p-0 font-[inherit] font-semibold"
        >
          <ArrowLeftIcon /> Back to sections
        </button>
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="bg-lv-surface-2 text-lv-text-2 rounded-app-md grid h-12 w-16 shrink-0 place-items-center"
          >
            {GROUP_ICONS[locked.group]}
          </span>
          <h3
            tabIndex={-1}
            className="text-app-heading m-0 font-semibold outline-none"
          >
            {locked.label}
          </h3>
        </div>
        <p className="m-0">
          {locked.hint}. It’s in the {pack}.
        </p>
        <div className="border-lv-line rounded-app-lg flex flex-col gap-2 border p-3">
          <p className="m-0 font-semibold" data-pack-lock>
            {packLockLine(shown)}
          </p>
          <p className="text-lv-text-2 text-app-small m-0">
            {pack}: {names.length} sections
          </p>
          <ul className="text-lv-text-2 text-app-small m-0 flex list-disc flex-col gap-0.5 ps-5">
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
        <p className="m-0">{packNote(shown)}</p>
        <p className="text-lv-text-2 m-0">{SECTION_PACK_WORDS.addComesNext}</p>
        {packsHref && shown.owned !== null ? (
          <Link
            href={packsHref}
            className="text-lv-link font-semibold underline-offset-4 hover:underline"
          >
            See section packs
          </Link>
        ) : null}
      </div>
    );
  }

  const row = (choice: SectionChoice) => (
    <li key={choice.type}>
      <button
        type="button"
        data-section={choice.type}
        data-section-locked={choice.pack}
        data-section-soon={choice.soon ? '' : undefined}
        onClick={() => {
          if (canAdd(choice)) return onPick(choice.type);
          lastLocked.current = choice.type;
          setLocked(choice);
        }}
        className="border-lv-line text-lv-text hover:border-lv-link rounded-app-lg flex min-h-16 w-full cursor-pointer items-center gap-3 border bg-transparent p-2 pe-3 text-start font-[inherit] transition-colors"
      >
        <span
          data-section-preview
          aria-hidden
          className="bg-lv-surface-2 text-lv-text-2 rounded-app-md grid h-12 w-16 shrink-0 place-items-center"
        >
          {GROUP_ICONS[choice.group]}
        </span>
        <span className="flex min-w-0 flex-col items-start">
          <span className="font-semibold">{choice.label}</span>{' '}
          <span className="text-lv-text-2 text-app-small">{choice.hint}</span>
          {choice.pack && (
            <>
              {' '}
              <span
                data-pack-lock
                className="bg-lv-surface-2 text-lv-text text-app-small mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold"
              >
                {packOf(choice.pack).owned ? null : <LockIcon size={14} />}
                {packLockLine(packOf(choice.pack))}
              </span>
            </>
          )}
        </span>
      </button>
    </li>
  );
  const list = (choices: SectionChoice[]) => (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {choices.map(row)}
    </ul>
  );

  return (
    <div ref={root} className="flex flex-col gap-4" data-section-picker>
      <div className="bg-lv-surface sticky top-0 z-10 flex flex-col gap-3 pt-1 pb-2">
        <form
          role="search"
          aria-label="Sections"
          onSubmit={(event) => event.preventDefault()}
          className="flex flex-col gap-1.5"
        >
          <label htmlFor={`${id}-find`} className="font-semibold">
            Find a section
          </label>
          <div className="relative">
            <SearchIcon
              className="text-lv-text-2 pointer-events-none absolute start-3 top-1/2 -translate-y-1/2"
              size={20}
            />
            <input
              id={`${id}-find`}
              type="search"
              value={query}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="search"
              aria-describedby={`${id}-count`}
              onChange={(event) => setQuery(event.target.value)}
              className="border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link min-h-control rounded-app-lg sm:text-app-body w-full border ps-10 pe-3 text-base transition-colors"
            />
          </div>
        </form>
        <div
          role="group"
          aria-label="Groups"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap"
        >
          {[{ id: null, label: 'All' }, ...groups].map((option) => (
            <button
              key={option.id ?? 'all'}
              type="button"
              aria-pressed={group === option.id}
              data-section-group={option.id ?? 'all'}
              onClick={() => setGroup(option.id)}
              className="text-lv-text aria-pressed:border-lv-brand aria-pressed:bg-lv-surface-2 border-lv-line hover:border-lv-link text-app-small min-h-10 shrink-0 cursor-pointer rounded-full border bg-transparent px-3.5 font-[inherit] font-semibold whitespace-nowrap transition-colors"
            >
              {option.label}
            </button>
          ))}
        </div>
        <p
          id={`${id}-count`}
          role="status"
          className="text-lv-text-2 text-app-small m-0"
        >
          {found.length
            ? `${count(found.length)}${searching ? ' found' : ''}${groupLabel ? ` in ${groupLabel}` : ''}`
            : `No sections match “${query.trim()}”${groupLabel ? ` in ${groupLabel}` : ''}. Try other words${groupLabel ? ' or All' : ''}.`}
        </p>
      </div>

      {group || searching
        ? list(found)
        : groups.map((shown) => (
            <section
              key={shown.id}
              aria-labelledby={`${id}-${shown.id}`}
              className="flex flex-col gap-2"
            >
              <h3
                id={`${id}-${shown.id}`}
                className="text-app-body m-0 font-semibold"
              >
                {shown.label}
              </h3>
              {list(found.filter((choice) => choice.group === shown.id))}
            </section>
          ))}
    </div>
  );
}
