'use client';

import type { BlockGroup } from '@levuche/ui';
import { useId, useState, type ReactNode } from 'react';
import {
  CardIcon,
  ChatIcon,
  LinkIcon,
  PictureIcon,
  PinIcon,
  SearchIcon,
  StarIcon,
  TextIcon,
  UserIcon,
} from '@/components/app-icons';
import {
  findSections,
  SHOWN_GROUPS,
  type SectionChoice,
} from '@/lib/section-menu';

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
  page: <PinIcon size={22} />,
};

const count = (n: number) => (n === 1 ? '1 section' : `${n} sections`);

/**
 * The list half of the "Add a section" sidebar: a search box, the groups as
 * buttons that narrow the list, and every section the panel offers, each
 * with its name, what it's for and a place for its picture. Picking one
 * calls `onPick`; the editor adds it and opens it.
 */
export function SectionPicker({
  onPick,
}: {
  onPick: (type: SectionChoice['type']) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<BlockGroup | null>(null);
  const found = findSections(query, group ?? undefined);
  const searching = query.trim() !== '';
  const groupLabel = SHOWN_GROUPS.find((g) => g.id === group)?.label;

  const row = (choice: SectionChoice) => (
    <li key={choice.type}>
      <button
        type="button"
        data-section={choice.type}
        onClick={() => onPick(choice.type)}
        className="border-lv-border text-lv-text hover:border-lv-link rounded-tile flex min-h-16 w-full cursor-pointer items-center gap-3 border-2 bg-transparent p-2 pe-3 text-start font-[inherit] transition-colors"
      >
        <span
          data-section-preview
          aria-hidden
          className="bg-lv-surface-2 text-lv-text-2 grid h-12 w-16 shrink-0 place-items-center rounded-lg"
        >
          {GROUP_ICONS[choice.group]}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{choice.label}</span>{' '}
          <span className="text-lv-text-2 text-small">{choice.hint}</span>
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
    <div className="flex flex-col gap-4" data-section-picker>
      <div className="bg-lv-card sticky top-0 z-10 flex flex-col gap-3 pt-1 pb-2">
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
              className="border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link min-h-control rounded-tile sm:text-body w-full border-2 ps-10 pe-3 text-base transition-colors"
            />
          </div>
        </form>
        <div
          role="group"
          aria-label="Groups"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap"
        >
          {[{ id: null, label: 'All' }, ...SHOWN_GROUPS].map((option) => (
            <button
              key={option.id ?? 'all'}
              type="button"
              aria-pressed={group === option.id}
              data-section-group={option.id ?? 'all'}
              onClick={() => setGroup(option.id)}
              className="text-lv-text aria-pressed:border-lv-primary aria-pressed:bg-lv-surface-2 border-lv-border hover:border-lv-link text-small min-h-10 shrink-0 cursor-pointer rounded-full border-2 bg-transparent px-3.5 font-[inherit] font-semibold whitespace-nowrap transition-colors"
            >
              {option.label}
            </button>
          ))}
        </div>
        <p
          id={`${id}-count`}
          role="status"
          className="text-lv-text-2 text-small m-0"
        >
          {found.length
            ? `${count(found.length)}${searching ? ' found' : ''}${groupLabel ? ` in ${groupLabel}` : ''}`
            : `No sections match “${query.trim()}”${groupLabel ? ` in ${groupLabel}` : ''}. Try other words${groupLabel ? ' or All' : ''}.`}
        </p>
      </div>

      {group || searching
        ? list(found)
        : SHOWN_GROUPS.map((shown) => (
            <section
              key={shown.id}
              aria-labelledby={`${id}-${shown.id}`}
              className="flex flex-col gap-2"
            >
              <h3 id={`${id}-${shown.id}`} className="text-body m-0 font-bold">
                {shown.label}
              </h3>
              {list(found.filter((choice) => choice.group === shown.id))}
            </section>
          ))}
    </div>
  );
}
