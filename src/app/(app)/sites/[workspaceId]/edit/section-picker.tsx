'use client';

import type { BlockGroup } from '@levuche/ui';
import { memo, useId, useState } from 'react';
import { useAppLanguage, useSay } from '@/components/app-words';
import { SearchIcon } from '@/components/app-icons';
import type { EditorBlockType, SellingBlockType } from '@/lib/blocks';
import {
  canAdd,
  findSections,
  sectionCount,
  shownGroups,
  type SectionChoice,
} from '@/lib/section-menu';
import { SectionDrawing } from './section-drawing';

/**
 * The list half of the "Add a section" sidebar: a search box, the groups as
 * buttons that narrow the list, and every section, each with its name, what
 * it's for and a small drawing of its shape (`SectionDrawing`, #705). Picking one the panel adds calls
 * `onPick`; the editor adds it and opens it. `selling` (sellingVisible, #186) lists the selling sections too.
 * Drawn again only when what it's given changes, never for typing in the
 * editor around it.
 */
export const SectionPicker = memo(function SectionPicker({
  onPick,
  selling = false,
  without,
}: {
  onPick: (type: EditorBlockType | SellingBlockType) => void;
  selling?: boolean;
  /** Sections Levuche has no key for yet (withoutKey). */
  without?: readonly string[];
}) {
  const id = useId();
  const say = useSay();
  const language = useAppLanguage();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<BlockGroup | null>(null);
  const options = { selling, without };
  const found = findSections(query, group ?? undefined, options, say);
  const searching = query.trim() !== '';
  const groups = shownGroups(options);
  const groupLabel = groups.find((g) => g.id === group)?.label;

  const row = (choice: SectionChoice) => (
    <li key={choice.type}>
      <button
        type="button"
        data-section={choice.type}
        onClick={() => {
          if (canAdd(choice)) onPick(choice.type);
        }}
        className="border-lv-line text-lv-text hover:border-lv-link rounded-app-lg flex min-h-16 w-full cursor-pointer items-center gap-3 border bg-transparent p-2 pe-3 text-start font-[inherit] transition-colors"
      >
        <span
          data-section-preview
          aria-hidden
          className="bg-lv-surface-2 text-lv-text-2 rounded-app-md grid h-12 w-16 shrink-0 place-items-center"
        >
          <SectionDrawing type={choice.type} />
        </span>
        <span className="flex min-w-0 flex-col items-start">
          <span className="font-semibold">{say(choice.label)}</span>{' '}
          <span className="text-lv-text-2 text-app-small">
            {say(choice.hint)}
          </span>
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
      <div className="bg-lv-surface sticky top-0 z-10 flex flex-col gap-3 pt-1 pb-2">
        <form
          role="search"
          aria-label={say('Sections')}
          onSubmit={(event) => event.preventDefault()}
          className="flex flex-col gap-1.5"
        >
          <label htmlFor={`${id}-find`} className="font-semibold">
            {say('Find a section')}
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
          aria-label={say('Groups')}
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
              {say(option.label)}
            </button>
          ))}
        </div>
        <p
          id={`${id}-count`}
          role="status"
          className="text-lv-text-2 text-app-small m-0"
        >
          {language && language !== 'en'
            ? found.length
              ? say('{count} sections', { count: found.length })
              : say('Nothing found. Try other words.')
            : found.length
              ? `${sectionCount(found.length)}${searching ? ' found' : ''}${groupLabel ? ` in ${groupLabel}` : ''}`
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
                {say(shown.label)}
              </h3>
              {list(found.filter((choice) => choice.group === shown.id))}
            </section>
          ))}
    </div>
  );
});
