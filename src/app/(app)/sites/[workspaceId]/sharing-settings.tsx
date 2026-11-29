'use client';

import { useActionState, useId } from 'react';
import { SharePicture } from '@/components/share-picture';
import { buttonClasses } from '@/lib/button';
import {
  LINK_TAG,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
  type ShareCard,
} from '@/lib/sharing';
import { saveSharing, setHiddenFromSearch } from './actions';

const control =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link w-full rounded-tile border-2 px-3 text-base transition-colors focus-visible:border-lv-primary disabled:hover:border-lv-border motion-reduce:transition-none sm:text-body';

/**
 * How the site shows up when its link is shared and in search (#7), on the
 * overview: the sharing picture as it's drawn now, the home page's title
 * and description, tagging links to other sites, and hiding the site from
 * search engines. The first three go out with the next publish; hiding
 * applies at once. Viewers see the settings with nothing to change.
 */
export function SharingSettings({
  workspaceId,
  editable,
  card,
  defaults,
  title,
  description,
  tagLinks,
  hideFromSearch,
}: {
  workspaceId: string;
  editable: boolean;
  /** The draft's sharing picture, as it would be drawn. */
  card: ShareCard;
  /** What's used when the creator sets nothing: the profile's. */
  defaults: { title: string; description: string | null };
  title: string | null;
  description: string | null;
  tagLinks: boolean;
  hideFromSearch: boolean;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveSharing, null);
  const [searched, setSearch, switching] = useActionState(
    setHiddenFromSearch,
    null
  );
  const tag = Object.entries(LINK_TAG)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-sharing
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-5 border-2"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-heading`} className="text-lead m-0 font-semibold">
          Sharing and search
        </h2>
        <p className="text-lv-text-2 text-small m-0">
          How your page looks when its link is shared, and in search results.
        </p>
      </div>

      <figure className="m-0 flex flex-col gap-2">
        <div
          aria-hidden="true"
          inert
          data-share-preview
          className="border-lv-border rounded-tile relative h-[158px] w-[300px] max-w-full overflow-hidden border-2"
        >
          <div className="absolute top-0 left-0 origin-top-left scale-25">
            <SharePicture card={card} />
          </div>
        </div>
        <figcaption className="text-lv-text-2 text-small">
          Your sharing picture, made from your page’s colours, name, tagline and
          photo. It changes when they do, once you publish.
        </figcaption>
      </figure>

      <form action={save} className="flex flex-col gap-4">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-title`} className="font-semibold">
            Title
          </label>
          <input
            id={`${id}-title`}
            name="title"
            type="text"
            autoComplete="off"
            defaultValue={title ?? ''}
            placeholder={defaults.title}
            maxLength={MAX_SHARE_TITLE}
            disabled={!editable}
            aria-describedby={`${id}-title-help`}
            className={control}
          />
          <p id={`${id}-title-help`} className="text-lv-text-2 text-small m-0">
            Shown in search results and when your link is shared. Left empty,
            it’s your name.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-description`} className="font-semibold">
            Description
          </label>
          <textarea
            id={`${id}-description`}
            name="description"
            rows={3}
            defaultValue={description ?? ''}
            placeholder={defaults.description ?? undefined}
            maxLength={MAX_SHARE_DESCRIPTION}
            disabled={!editable}
            aria-describedby={`${id}-description-help`}
            className={`${control} py-2`}
          />
          <p
            id={`${id}-description-help`}
            className="text-lv-text-2 text-small m-0"
          >
            {defaults.description
              ? 'A line or two under the title. Left empty, it’s your tagline.'
              : 'A line or two under the title. Left empty, none is shown.'}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex min-h-11 items-center gap-3">
            <input
              id={`${id}-tag`}
              name="tagLinks"
              type="checkbox"
              defaultChecked={tagLinks}
              disabled={!editable}
              aria-describedby={`${id}-tag-help`}
              className="accent-lv-primary size-5 shrink-0"
            />
            <label htmlFor={`${id}-tag`} className="font-semibold">
              Tag links to other sites
            </label>
          </div>
          <p id={`${id}-tag-help`} className="text-lv-text-2 text-small m-0">
            Adds <code className="break-all">{tag}</code> to your links, so the
            sites you link to can see visitors came from your page. Paid or
            affiliate links, and links that already carry a tag, stay as they
            are.
          </p>
        </div>
        {editable ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              aria-busy={saving || undefined}
              className={buttonClasses('primary')}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <p
              role="status"
              data-sharing-status
              className={`text-small m-0 empty:hidden ${saved?.ok === false ? 'text-lv-danger' : ''}`}
            >
              {saved?.message ?? ''}
            </p>
          </div>
        ) : null}
      </form>

      <form
        action={setSearch}
        aria-labelledby={`${id}-search`}
        className="border-lv-border flex flex-col gap-3 border-t-2 pt-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="hidden" value={String(!hideFromSearch)} />
        <div className="flex flex-col gap-1">
          <h3 id={`${id}-search`} className="text-lead m-0 font-semibold">
            Search engines
          </h3>
          <p data-search-state className="text-lv-text-2 text-small m-0">
            {hideFromSearch
              ? 'Hidden: your page asks search engines not to list it. People with the link can still open it.'
              : 'Search engines can list your page.'}{' '}
            This changes your live page straight away.
          </p>
          {editable ? (
            <p
              role="status"
              data-search-status
              className={`text-small m-0 empty:hidden ${searched?.ok === false ? 'text-lv-danger' : ''}`}
            >
              {searched?.message ?? ''}
            </p>
          ) : null}
        </div>
        {editable ? (
          <button
            type="submit"
            disabled={switching}
            aria-busy={switching || undefined}
            className={buttonClasses(
              'outline',
              'shrink-0 self-start sm:self-auto'
            )}
          >
            {hideFromSearch ? 'Show in search' : 'Hide from search'}
          </button>
        ) : null}
      </form>
    </section>
  );
}
