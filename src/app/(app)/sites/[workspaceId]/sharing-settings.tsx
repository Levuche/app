'use client';

import { useActionState, useId } from 'react';
import { SharePicture } from '@/components/share-picture';
import { buttonClasses } from '@/lib/button';
import {
  LINK_TAG,
  taggedHref,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
  type ShareCard,
} from '@/lib/sharing';
import {
  saveSharing,
  saveTagLinks,
  setHiddenFromSearch,
  type SharingResult,
} from './actions';

const control =
  'min-h-control border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link w-full rounded-tile border-2 px-3 text-base transition-colors focus-visible:border-lv-primary disabled:hover:border-lv-border motion-reduce:transition-none sm:text-body';

/** The line under a save button: what the save did, red when it failed. */
function Outcome({ result, name }: { result: SharingResult; name: string }) {
  return (
    <p
      role="status"
      {...{ [`data-${name}-status`]: '' }}
      className={`text-small m-0 empty:hidden ${result?.ok === false ? 'text-lv-danger' : ''}`}
    >
      {result?.message ?? ''}
    </p>
  );
}

/**
 * How the page's link looks when it's shared and in search results (#7), in
 * Settings: the sharing picture as it's drawn now, and the home page's
 * title and description. They go out with the next publish. Viewers see
 * them with nothing to change.
 */
export function ShareLookSettings({
  workspaceId,
  editable,
  card,
  defaults,
  title,
  description,
}: {
  workspaceId: string;
  editable: boolean;
  /** The draft's sharing picture, as it would be drawn. */
  card: ShareCard;
  /** What's used when the creator sets nothing: the profile's. */
  defaults: { title: string; description: string | null };
  title: string | null;
  description: string | null;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveSharing, null);

  return (
    <div data-sharing className="flex flex-col gap-5">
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
          The picture people see with your link, made from your page’s colours,
          name, tagline and photo. It changes when they do, once you publish.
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
            Shown with your link and in search results. Left empty, it’s your
            name.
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
            <Outcome result={saved} name="sharing" />
          </div>
        ) : null}
      </form>
    </div>
  );
}

/**
 * Tagging links to other sites (#7): adds a tag to the creator's links so
 * the sites they link to can see visitors came from their page. Goes out
 * with the next publish.
 */
export function TagLinksSetting({
  workspaceId,
  handle,
  editable,
  tagLinks,
}: {
  workspaceId: string;
  handle: string;
  editable: boolean;
  tagLinks: boolean;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveTagLinks, null);
  const tag = Object.entries(LINK_TAG)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  const example = taggedHref('https://shop.example/hat', [], {
    handle,
    blockType: 'link-card',
  });

  return (
    <form action={save} data-tag-links className="flex flex-col gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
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
          Tell the sites you link to that people came from your page
        </label>
      </div>
      <p id={`${id}-tag-help`} className="text-lv-text-2 text-small m-0">
        Adds <code className="break-all">{tag}</code>, your page’s name and the
        kind of section to your links. A shop link in a link card then opens as{' '}
        <code className="break-all" data-tag-example>
          {example}
        </code>
        . Paid or affiliate links, and links that already carry a tag, stay as
        they are.
      </p>
      {editable ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving || undefined}
            className={buttonClasses('outline')}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <Outcome result={saved} name="tag-links" />
        </div>
      ) : null}
    </form>
  );
}

/**
 * Hiding the page from search engines, or letting them list it again (#7).
 * It changes the live page at once, with no publish.
 */
export function SearchSetting({
  workspaceId,
  editable,
  hideFromSearch,
}: {
  workspaceId: string;
  editable: boolean;
  hideFromSearch: boolean;
}) {
  const [searched, setSearch, switching] = useActionState(
    setHiddenFromSearch,
    null
  );

  return (
    <form action={setSearch} className="flex flex-col gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="hidden" value={String(!hideFromSearch)} />
      <p data-search-state className="m-0">
        {hideFromSearch
          ? 'Hidden: your page asks search engines not to list it. People with the link can still open it.'
          : 'Search engines like Google can list your page.'}{' '}
        This changes your live page straight away.
      </p>
      {editable ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={switching}
            aria-busy={switching || undefined}
            className={buttonClasses('outline')}
          >
            {hideFromSearch ? 'Show in search' : 'Hide from search'}
          </button>
          <Outcome result={searched} name="search" />
        </div>
      ) : null}
    </form>
  );
}
