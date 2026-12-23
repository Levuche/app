'use client';

import type { PictureSetting } from '@levuche/ui';
import { useActionState, useId, useState } from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { SharePicture } from '@/components/share-picture';
import { PictureControl, PictureUploads } from '@/components/settings/picture';
import { buttonClasses } from '@/lib/button';
import {
  barColorHex,
  LINK_TAG,
  taggedHref,
  MAX_SHARE_DESCRIPTION,
  MAX_SHARE_TITLE,
  SITE_ICON_SIDE,
  type ShareCard,
  type SharingLook,
} from '@/lib/sharing';
import { pictureUploader } from './edit/picture-uploader';
import {
  saveSharing,
  saveTagLinks,
  setHiddenFromSearch,
  type SharingResult,
  type SharingSeen,
} from './actions';

const control =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link w-full rounded-app-md border px-3 text-base transition-colors focus-visible:border-lv-primary disabled:hover:border-lv-line motion-reduce:transition-none sm:text-app-body';

/** The line under a save button: what the save did, red when it failed. */
function Outcome({ result, name }: { result: SharingResult; name: string }) {
  return (
    <p
      role="status"
      {...{ [`data-${name}-status`]: '' }}
      className={`text-app-small m-0 empty:hidden ${result?.ok === false ? 'text-lv-danger' : ''}`}
    >
      {result?.message ?? ''}
    </p>
  );
}

const SHARE_PICTURE_FIELD: PictureSetting = {
  type: 'picture',
  name: 'sharePicture',
  label: 'Your own sharing picture',
  help: 'Shown with your link in place of the one made for you. It’s cut to 1200 × 630, so a wide picture works best.',
};

const SITE_ICON_FIELD: PictureSetting = {
  type: 'picture',
  name: 'siteIcon',
  label: 'Site icon',
  help: `Shown in browser tabs, bookmarks and on phones’ home screens, in place of Levuche’s. It’s cut to a square, so use a square picture of at least ${SITE_ICON_SIDE} pixels.`,
};

/**
 * How the page's link looks when it's shared and in search results (#7), in
 * Settings: the sharing picture as it's drawn now (or the creator's own),
 * the home page's title and description, and the site's own browser bar
 * colour and icon (C17). They go out with the next publish. Viewers see
 * them with nothing to change.
 */
export function ShareLookSettings({
  workspaceId,
  editable,
  card,
  defaults,
  title,
  description,
  look,
  seen: drawn,
  pageColor,
}: {
  workspaceId: string;
  editable: boolean;
  /** The draft's sharing picture, as it would be drawn. */
  card: ShareCard;
  /** What's used when the creator sets nothing: the profile's. */
  defaults: { title: string; description: string | null };
  title: string | null;
  description: string | null;
  /** The site's own sharing picture, bar colour and icon (C17). */
  look: SharingLook;
  /** The words and look exactly as stored, as the save's `seen` (#437). */
  seen: SharingSeen;
  /** The page colour, offered as the bar colour; null when not known. */
  pageColor: string | null;
}) {
  const id = useId();
  const [saved, save, saving] = useActionState(saveSharing, null);
  const seen = useSeen(drawn, saved?.seen);
  const [upload] = useState(() => pictureUploader(workspaceId));
  const [picture, setPicture] = useState(look.picture ?? '');
  const [icon, setIcon] = useState(look.icon ?? '');
  const [barColor, setBarColor] = useState(look.barColor ?? '');
  const barHex = barColorHex(barColor);
  const shown: ShareCard = picture ? { ...card, picture } : card;
  // Viewers get no buttons at all, Help included.
  const field = (one: PictureSetting) =>
    editable ? one : { ...one, help: undefined };

  return (
    <div data-sharing className="flex flex-col gap-5">
      <figure className="m-0 flex flex-col gap-2">
        <div
          aria-hidden="true"
          inert
          data-share-preview
          className="border-lv-line rounded-app-md relative h-[158px] w-[300px] max-w-full overflow-hidden border"
        >
          <div className="absolute top-0 left-0 origin-top-left scale-25">
            <SharePicture card={shown} />
          </div>
        </div>
        <figcaption className="text-lv-text-2 text-app-small">
          {picture
            ? 'The picture people see with your link: your own, cut to fit. Visitors see it once you publish.'
            : 'The picture people see with your link, made from your page’s colours, name, tagline and photo. It changes when they do, once you publish.'}
        </figcaption>
      </figure>

      <form action={save} className="flex flex-col gap-4">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <SeenField value={seen} />
        <input type="hidden" name="sharePicture" value={picture} />
        <input type="hidden" name="siteIcon" value={icon} />
        <PictureUploads.Provider value={editable ? upload : null}>
          <div data-share-own-picture className="@container">
            <PictureControl
              field={field(SHARE_PICTURE_FIELD)}
              path="sharePicture"
              value={picture || undefined}
              onChange={(next) =>
                setPicture(typeof next === 'string' ? next.trim() : '')
              }
              disabled={!editable}
            />
          </div>
        </PictureUploads.Provider>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-title`} className="font-semibold">
            Title
          </label>
          <input
            id={`${id}-title`}
            name="title"
            type="text"
            autoComplete="off"
            defaultValue={saved?.typed?.title ?? title ?? ''}
            placeholder={defaults.title}
            maxLength={MAX_SHARE_TITLE}
            disabled={!editable}
            aria-describedby={`${id}-title-help`}
            className={control}
          />
          <p
            id={`${id}-title-help`}
            className="text-lv-text-2 text-app-small m-0"
          >
            Shown with your link and in search results. Left empty, it’s your
            name, with your tagline after it in search results.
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
            defaultValue={saved?.typed?.description ?? description ?? ''}
            placeholder={defaults.description ?? undefined}
            maxLength={MAX_SHARE_DESCRIPTION}
            disabled={!editable}
            aria-describedby={`${id}-description-help`}
            className={`${control} py-2`}
          />
          <p
            id={`${id}-description-help`}
            className="text-lv-text-2 text-app-small m-0"
          >
            {defaults.description
              ? 'A line or two under the title. Left empty, it’s your tagline.'
              : 'A line or two under the title. Left empty, none is shown.'}
          </p>
        </div>
        <div data-bar-color className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-bar`} className="font-semibold">
            Browser bar colour
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden="true"
              className="border-lv-line-strong rounded-app-md size-10 shrink-0 border"
              style={barHex ? { background: barHex } : undefined}
            />
            <input
              id={`${id}-bar`}
              name="barColor"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={barColor}
              onChange={(event) => setBarColor(event.target.value)}
              placeholder="#rrggbb"
              maxLength={7}
              disabled={!editable}
              aria-invalid={barColor.trim() !== '' && !barHex}
              aria-describedby={`${id}-bar-help`}
              className={`${control} max-w-40 font-mono`}
            />
            {editable && pageColor && barHex !== pageColor ? (
              <button
                type="button"
                onClick={() => setBarColor(pageColor)}
                className={buttonClasses('outline')}
              >
                Use my page colour
              </button>
            ) : null}
            {editable && barColor ? (
              <button
                type="button"
                onClick={() => setBarColor('')}
                className={buttonClasses('outline')}
              >
                Remove
              </button>
            ) : null}
          </div>
          <p
            id={`${id}-bar-help`}
            className="text-lv-text-2 text-app-small m-0"
          >
            Phones paint their browser’s bar this colour on your page, as a code
            like #f6f0e6. Left empty, the browser picks.
          </p>
        </div>
        <PictureUploads.Provider value={editable ? upload : null}>
          <div data-site-icon className="@container">
            <PictureControl
              field={field(SITE_ICON_FIELD)}
              path="siteIcon"
              value={icon || undefined}
              onChange={(next) =>
                setIcon(typeof next === 'string' ? next.trim() : '')
              }
              disabled={!editable}
            />
          </div>
        </PictureUploads.Provider>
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
  const seen = useSeen(tagLinks, saved?.seen);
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
      <SeenField value={seen} />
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
      <p id={`${id}-tag-help`} className="text-lv-text-2 text-app-small m-0">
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
