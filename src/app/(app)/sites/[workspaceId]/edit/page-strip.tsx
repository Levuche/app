'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import {
  ArrowLeftIcon,
  CopyIcon,
  DotsIcon,
  EyeIcon,
  GearIcon,
  HomeIcon,
  LinkIcon,
  PlusIcon,
  TrashIcon,
} from '@/components/app-icons';
import {
  Banner,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  Menu,
  type MenuItem,
  Radio,
  SelectField,
  StatusChip,
  TextArea,
  TextField,
  useToast,
} from '@/components/app-ui';
import { useSay } from '@/components/app-words';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { LinkPending } from '@/components/link-pending';
import type { ChipTone } from '@/lib/app-ui';
import { buttonClasses } from '@/lib/button';
import type { PageFields } from '@/lib/page-store';
import { MAX_SHARE_DESCRIPTION, MAX_SHARE_TITLE } from '@/lib/sharing';
import {
  freePagePath,
  MAX_PAGE_TITLE,
  MAX_PAGES,
  PAGE_KINDS,
  type PageCard,
  type PageKind,
  pagePathError,
  pathInside,
  pathParts,
  pathsInside,
  pageState,
  pageTitle,
  pageTitleError,
} from '@/lib/site-pages';
import {
  addPage,
  copyPage,
  makeHomePage,
  movePage,
  type PageLink,
  pageLink,
  savePageSettings,
  setPageRemoved,
} from './page-actions';

const TONES: Record<string, ChipTone> = {
  Live: 'live',
  Draft: 'draft',
  Hidden: 'plain',
};

/** Where the editor opens a page; Home is the editor's own address. */
export const pageHref = (workspaceId: string, page: PageCard) =>
  `/sites/${workspaceId}/edit${page.isHome ? '' : `?page=${page.id}`}`;

const fieldsOf = ({
  title,
  path,
  hidden,
  shareTitle,
  shareDescription,
}: PageCard): PageFields => ({
  title,
  path,
  hidden,
  shareTitle,
  shareDescription,
});

/**
 * The site's pages in menu order, above the editor (#22): each opens its
 * page there, the one that's open carries a menu of what can be done with
 * it, and "Add a page" starts a new one. Everything here is the draft's:
 * visitors see it after Publish. Someone who can't edit gets the links only.
 */
export function PageStrip({
  workspaceId,
  address,
  pages,
  openId,
  siteName,
  taken,
  canEdit,
  canAdd,
  cost,
}: {
  workspaceId: string;
  /** The site's address, as "levuche.page/sam". */
  address: string;
  /** Every page of the draft, removed ones too, in menu order. */
  pages: readonly PageCard[];
  /** The page the editor shows. */
  openId: string;
  /** The site's name, after a page's own where its link is shared. */
  siteName: string;
  /** Addresses that are pages' or policies' already. */
  taken: readonly string[];
  canEdit: boolean;
  /** Whether more pages may be added (sitePagesOn). */
  canAdd: boolean;
  /** What several pages cost, or null when there's nothing to buy. */
  cost: string | null;
}) {
  const router = useRouter();
  const say = useSay();
  const toast = useToast();
  const [busy, startBusy] = useTransition();
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');
  const adding = useRef<HTMLDialogElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const linking = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState<PageLink | null>(null);
  /** A new form each time a dialog opens, so it starts from what's saved. */
  const [opened, setOpened] = useState(0);
  const id = useId();

  const shown = pages.filter((page) => !page.removed);
  const removed = pages.filter((page) => page.removed);
  const open = shown.find((page) => page.id === openId) ?? shown[0];
  const at = shown.indexOf(open);
  const full = shown.length >= MAX_PAGES;

  // Many pages, or long names, don't fit: the open one is scrolled into the
  // strip, which alone moves (scrollIntoView could move the screen too).
  const openCard = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const list = openCard.current?.parentElement;
    if (!openCard.current || !list) return;
    const card = openCard.current.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    const before = card.left - frame.left - 4;
    const after = card.right - frame.right + 4;
    if (before < 0) list.scrollLeft += before;
    else if (after > 0) list.scrollLeft += Math.min(after, before);
  }, [open.id, at]);

  /** Runs one change, says why it wasn't made, and shows the pages again. */
  const run = <T,>(
    change: Promise<{ ok: T } | { error: string }>,
    then?: (value: T) => void
  ) =>
    startBusy(async () => {
      setFailed('');
      const done = await change.catch(() => ({
        error: 'That didn’t work. Reload the page and try again.',
      }));
      if ('error' in done) {
        setFailed(done.error);
        return;
      }
      if (then) then(done.ok);
      else router.refresh();
    });

  const openPage = (pageId: string) =>
    router.push(`/sites/${workspaceId}/edit?page=${pageId}`);

  const show = (dialog: typeof adding) => {
    setFailed('');
    setOpened((n) => n + 1);
    dialog.current?.showModal();
  };

  const move = (to: number) =>
    run(movePage(workspaceId, open.id, to), () => {
      setSaid(`${open.title} is now ${to + 1} of ${shown.length}.`);
      router.refresh();
    });

  const putBack = (page: PageCard) =>
    run(setPageRemoved(workspaceId, page.id, false), () => {
      toast.show(`${page.title} is back`);
      openPage(page.id);
    });

  const findLink = (blockId: string | null) =>
    run(pageLink(workspaceId, open.id, blockId), setLink);

  const items: MenuItem[] = [
    {
      label: 'Page settings',
      icon: <GearIcon />,
      onSelect: () => show(settings),
    },
    {
      label: 'Link and QR code',
      icon: <LinkIcon />,
      onSelect: () => {
        setLink(null);
        show(linking);
        findLink(null);
      },
    },
    ...(open.isHome
      ? []
      : [
          {
            label: open.hidden ? 'Show in the menu' : 'Hide from the menu',
            icon: <EyeIcon />,
            onSelect: () =>
              run(
                savePageSettings(
                  workspaceId,
                  open.id,
                  { ...fieldsOf(open), hidden: !open.hidden },
                  fieldsOf(open)
                ),
                () => {
                  toast.show(
                    open.hidden
                      ? `${open.title} is in the menu`
                      : `${open.title} is hidden`,
                    { tone: 'ok', detail: 'Visitors see it after you publish.' }
                  );
                  router.refresh();
                }
              ),
          },
          {
            label: 'Make this Home',
            icon: <HomeIcon />,
            onSelect: () =>
              run(makeHomePage(workspaceId, open.id), () => {
                toast.show(`${open.title} is Home now`, {
                  tone: 'ok',
                  detail: `${shown[0].title} is the page after it. Visitors see this after you publish.`,
                });
                router.push(`/sites/${workspaceId}/edit`);
                router.refresh();
              }),
          },
          {
            label: 'Move earlier',
            icon: <ArrowLeftIcon />,
            disabledReason: at <= 1 ? 'Home stays first.' : undefined,
            onSelect: () => move(at - 1),
          },
          {
            label: 'Move later',
            icon: <ArrowLeftIcon className="-scale-x-100" />,
            disabledReason:
              at === shown.length - 1 ? 'It’s the last page.' : undefined,
            onSelect: () => move(at + 1),
          },
        ]),
    ...(canAdd
      ? [
          {
            label: 'Copy page',
            icon: <CopyIcon />,
            disabledReason: full
              ? `A site holds up to ${MAX_PAGES} pages.`
              : undefined,
            onSelect: () =>
              run(copyPage(workspaceId, open.id), (copy) => {
                toast.show(`${open.title} is copied`, {
                  detail: 'The copy stays hidden until you show it.',
                });
                openPage(copy);
              }),
          },
        ]
      : []),
    ...(open.isHome
      ? []
      : [
          {
            label: 'Remove page',
            icon: <TrashIcon />,
            destructive: true,
            onSelect: () =>
              run(setPageRemoved(workspaceId, open.id, true), () => {
                toast.show(`${open.title} is removed`, {
                  action: { label: 'Undo', run: () => putBack(open) },
                });
                router.push(`/sites/${workspaceId}/edit`);
              }),
          },
        ]),
  ];

  return (
    <div
      data-page-strip
      aria-busy={busy}
      className="font-app flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <nav aria-label="Pages on your site" className="min-w-0">
          <ul className="m-0 flex list-none gap-2 overflow-x-auto p-1">
            {shown.map((page) => {
              const state = pageState(page);
              const here = page.id === open.id;
              const { inside } = pathParts(page.path);
              const parent = inside
                ? shown.find((one) => one.path === inside)
                : undefined;
              return (
                <li
                  key={page.id}
                  ref={here ? openCard : undefined}
                  className="shrink-0"
                >
                  <Link
                    href={pageHref(workspaceId, page)}
                    aria-current={here ? 'page' : undefined}
                    data-page-card={page.id}
                    className={`rounded-app-md text-lv-text flex min-h-11 items-center gap-2 border px-3 no-underline focus-visible:outline-offset-0 ${
                      here
                        ? 'border-lv-primary bg-lv-surface font-semibold'
                        : 'border-lv-line bg-lv-surface-2 hover:bg-lv-surface'
                    }`}
                  >
                    {page.isHome ? <HomeIcon /> : null}
                    {parent ? (
                      <span className="text-lv-text-2 max-w-24 truncate font-normal">
                        {parent.title} /
                      </span>
                    ) : null}
                    <span className="max-w-40 truncate" title={page.title}>
                      {page.isHome ? say(page.title) : page.title}
                    </span>
                    {page.isHome && state === 'Draft' ? null : (
                      <StatusChip tone={TONES[state]}>{state}</StatusChip>
                    )}
                    <LinkPending />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {canEdit ? (
          <Menu
            label={`Options for ${open.title}`}
            trigger={<DotsIcon />}
            iconOnly
            items={items}
          />
        ) : null}
        {canEdit && canAdd && !full ? (
          <Button
            icon={<PlusIcon />}
            loading={busy}
            data-add-page
            onClick={() => show(adding)}
          >
            {say('Add a page')}
          </Button>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
      {canEdit && canAdd && full ? (
        <p className="text-app-small text-lv-text-2 m-0">
          {MAX_PAGES} of {MAX_PAGES} pages, the most a site holds.
        </p>
      ) : null}
      {failed ? <Banner tone="err" title={failed} /> : null}
      {removed.length ? (
        <ul
          data-removed-pages
          className="text-app-small text-lv-text-2 m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0"
        >
          {removed.map((page) => (
            <li key={page.id} className="flex items-center gap-1">
              {/* One visitors never had, as after a discard, is off already. */}
              <span>
                {page.title}{' '}
                {page.live ? 'goes when you publish.' : 'is removed.'}
              </span>
              {canEdit ? (
                <Button
                  look="ghost"
                  disabled={busy || full}
                  onClick={() => putBack(page)}
                >
                  Put back<span className="sr-only"> {page.title}</span>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit && canAdd ? (
        <Dialog
          ref={adding}
          id={`${id}-add`}
          title="Add a page"
          wide
          onClose={() => setFailed('')}
        >
          <AddForm
            key={`add-${opened}`}
            address={address}
            cost={cost}
            parents={parentsFor(shown)}
            taken={taken}
            busy={busy}
            failed={failed}
            onAdd={(kind, title, path) =>
              run(addPage(workspaceId, kind, title, path), (page) => {
                adding.current?.close();
                toast.show(`${title} is added`, {
                  detail: 'It stays hidden until you show it in the menu.',
                });
                openPage(page);
              })
            }
          />
        </Dialog>
      ) : null}
      {canEdit ? (
        <Dialog
          ref={linking}
          id={`${id}-link`}
          title={`Link to ${open.title}`}
          wide
          onClose={() => setFailed('')}
        >
          <LinkPanel
            key={`link-${opened}`}
            link={link}
            busy={busy}
            failed={failed}
            live={open.live}
            name={open.path.replace('/', '-') || 'home'}
            shortLinks={`/sites/${workspaceId}/settings?open=links#links`}
            onPick={findLink}
          />
        </Dialog>
      ) : null}
      {canEdit ? (
        <Dialog
          ref={settings}
          id={`${id}-settings`}
          title={`${open.title} settings`}
          wide
          onClose={() => setFailed('')}
        >
          <SettingsForm
            // Starts again when the page itself changes under it, so it never
            // saves back what it showed before.
            key={`settings-${opened}-${open.id}-${open.path}-${open.hidden}`}
            page={open}
            address={address}
            siteName={siteName}
            sharing={`/sites/${workspaceId}/settings?open=sharing#sharing`}
            parents={parentsFor(shown, open)}
            taken={taken.filter((path) => path !== open.path)}
            busy={busy}
            failed={failed}
            onSave={(fields) =>
              run(
                savePageSettings(workspaceId, open.id, fields, fieldsOf(open)),
                () => {
                  settings.current?.close();
                  toast.show('Page settings saved');
                  router.refresh();
                }
              )
            }
          />
        </Dialog>
      ) : null}
    </div>
  );
}

/** A page others can be inside: its address and its name. */
type Parent = { path: string; title: string };

/**
 * The pages `page` can go inside, or a new one can: those beside Home that
 * aren't inside another. None for a page with others inside it, as one
 * step is as deep as addresses go.
 */
function parentsFor(shown: readonly PageCard[], page?: PageCard): Parent[] {
  const paths = shown.map((one) => one.path);
  if (page && pathsInside(page.path, paths).length) return [];
  return shown.filter(
    (one) => one.path && !one.path.includes('/') && one.id !== page?.id
  );
}

/** A page's name and address, as both forms ask for them. */
function NameFields({
  address,
  title,
  inside,
  end,
  parents,
  errors,
  onTitle,
  onInside,
  onEnd,
  home = false,
}: {
  address: string;
  title: string;
  /** The address of the page it's inside, or ''. */
  inside: string;
  /** Its own part of the address. */
  end: string;
  parents: readonly Parent[];
  errors: { title?: string | null; path?: string | null };
  onTitle: (title: string) => void;
  onInside: (path: string) => void;
  onEnd: (path: string) => void;
  /** Home's address is the site's own, so there's none to ask for. */
  home?: boolean;
}) {
  return (
    <>
      <TextField
        label="Page name"
        hint="Shown in the menu. One or two words fit best."
        value={title}
        maxLength={MAX_PAGE_TITLE}
        error={errors.title}
        onChange={(event) => onTitle(event.target.value)}
      />
      {!home && (parents.length || inside) ? (
        <SelectField
          label="Where it goes"
          hint="Inside a page, its address starts with that page’s."
          value={inside}
          onChange={(event) => onInside(event.target.value)}
        >
          <option value="">On its own</option>
          {parents.map((one) => (
            <option key={one.path} value={one.path}>
              Inside {one.title}
            </option>
          ))}
          {inside && !parents.some((one) => one.path === inside) ? (
            <option value={inside}>
              Under /{inside}, where no page is now
            </option>
          ) : null}
        </SelectField>
      ) : null}
      {home ? null : (
        <TextField
          label="Page address"
          // Only the page it's inside, cut short, or a phone has no room left.
          prefix={
            inside
              ? `…/${inside.length > 16 ? `${inside.slice(0, 15)}…` : inside}/`
              : `${address}/`
          }
          value={end}
          error={errors.path}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onEnd(event.target.value.toLowerCase())}
        />
      )}
    </>
  );
}

/** Adding a page: what kind it is, then its name and address. */
function AddForm({
  address,
  cost,
  parents,
  taken,
  busy,
  failed,
  onAdd,
}: {
  address: string;
  parents: readonly Parent[];
  taken: readonly string[];
  busy: boolean;
  failed: string;
  cost: string | null;
  onAdd: (kind: PageKind, title: string, path: string) => void;
}) {
  const used = new Set(taken);
  const [kind, setKind] = useState<PageKind>('shop');
  // Null until the creator types their own: then it follows the kind, and
  // the address follows the name.
  const [typedTitle, setTitle] = useState<string | null>(null);
  const [inside, setInside] = useState('');
  const [typedEnd, setEnd] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const title =
    typedTitle ??
    (kind === 'other'
      ? ''
      : (PAGE_KINDS.find((one) => one.id === kind)?.label ?? ''));
  const name = pageTitle(title);
  const path =
    typedEnd === null
      ? name
        ? freePagePath(name, used, inside)
        : ''
      : pathInside(inside, typedEnd);
  const errors = {
    title: tried ? pageTitleError(name) : null,
    path: tried || typedEnd ? pagePathError(path, used) : null,
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (pageTitleError(name) || pagePathError(path, used)) return;
        onAdd(kind, name, path);
      }}
    >
      <fieldset className="m-0 grid gap-3 border-0 p-0 sm:grid-cols-2">
        <legend className="text-app-label mb-2 p-0">What kind of page?</legend>
        {PAGE_KINDS.map((one) => (
          <Radio
            key={one.id}
            name="page-kind"
            value={one.id}
            checked={kind === one.id}
            onChange={() => setKind(one.id)}
            label={one.label}
            hint={one.hint}
          />
        ))}
      </fieldset>
      <NameFields
        address={address}
        title={title}
        inside={inside}
        end={pathParts(path).end}
        parents={parents}
        errors={errors}
        onTitle={setTitle}
        onInside={setInside}
        onEnd={setEnd}
      />
      {cost ? (
        <p data-pages-cost className="text-app-small text-lv-text-2 m-0">
          {cost}
        </p>
      ) : null}
      {failed ? <Banner tone="err" title={failed} /> : null}
      <DialogActions>
        <GuideLink guide="more-pages" place="add-a-page" />
        <Button type="submit" look="primary" loading={busy}>
          Add page
        </Button>
      </DialogActions>
    </form>
  );
}

/** A page's own settings: name, address, the menu, and how its link looks. */
function SettingsForm({
  page,
  address,
  siteName,
  sharing,
  parents,
  taken,
  busy,
  failed,
  onSave,
}: {
  page: PageCard;
  address: string;
  siteName: string;
  /** Where Home's words are set, with the picture for the whole site. */
  sharing: string;
  parents: readonly Parent[];
  taken: readonly string[];
  busy: boolean;
  failed: string;
  onSave: (fields: PageFields) => void;
}) {
  const used = new Set(taken);
  const [title, setTitle] = useState(page.title);
  const [inside, setInside] = useState(pathParts(page.path).inside);
  const [end, setEnd] = useState(pathParts(page.path).end);
  const path = pathInside(inside, end);
  const [inMenu, setInMenu] = useState(!page.hidden);
  const [shareTitle, setShareTitle] = useState(page.shareTitle ?? '');
  const [shareDescription, setShareDescription] = useState(
    page.shareDescription ?? ''
  );
  const errors = {
    title: pageTitleError(pageTitle(title)),
    path:
      page.isHome || path === page.path
        ? null
        : pagePathError(path, used, page.path),
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (errors.title || errors.path) return;
        onSave({
          title: pageTitle(title),
          path,
          hidden: !inMenu,
          shareTitle: page.isHome ? page.shareTitle : shareTitle,
          shareDescription: page.isHome
            ? page.shareDescription
            : shareDescription,
        });
      }}
    >
      <NameFields
        address={address}
        title={title}
        inside={inside}
        end={end}
        parents={parents}
        errors={errors}
        onTitle={setTitle}
        onInside={setInside}
        onEnd={setEnd}
        home={page.isHome}
      />
      {!page.isHome && page.live && path !== page.path ? (
        <Banner
          title={`Links to ${address}/${page.path} go on to the new address`}
        >
          From when you publish, unless another page takes the old one.
          {pathsInside(page.path, taken).length
            ? ' The pages inside it move with it.'
            : ''}
        </Banner>
      ) : null}
      {page.isHome ? null : (
        <Checkbox
          checked={inMenu}
          onChange={(event) => setInMenu(event.target.checked)}
          label="Show in the menu"
          hint="Off, only people with its address can open it, and search engines leave it out."
        />
      )}
      {page.isHome ? (
        <p className="text-app-small text-lv-text-2 m-0">
          What Home’s link says when it’s shared, and the picture for your whole
          site, are in{' '}
          <Link
            href={sharing}
            className="text-lv-link font-semibold underline-offset-4 hover:underline"
          >
            Settings
          </Link>
          .
        </p>
      ) : (
        <fieldset
          data-page-sharing
          className="m-0 flex flex-col gap-4 border-0 p-0"
        >
          <legend className="text-app-label mb-2 p-0">
            When its link is shared, and in search
          </legend>
          <TextField
            label="Title"
            optional
            hint="Left empty, it’s the page’s name and your site’s."
            placeholder={`${pageTitle(title) || page.title} | ${siteName}`}
            value={shareTitle}
            maxLength={MAX_SHARE_TITLE}
            onChange={(event) => setShareTitle(event.target.value)}
          />
          <TextArea
            label="Description"
            optional
            hint="A line or two under the title. Left empty, none is shown."
            rows={2}
            value={shareDescription}
            maxLength={MAX_SHARE_DESCRIPTION}
            onChange={(event) => setShareDescription(event.target.value)}
          />
        </fieldset>
      )}
      {failed ? <Banner tone="err" title={failed} /> : null}
      <DialogActions>
        <GuideLink guide="more-pages" place="change-a-page" />
        <Button type="submit" look="primary" loading={busy}>
          Save
        </Button>
      </DialogActions>
    </form>
  );
}

/** A page's address and QR code, or one section's, to copy and save. */
function LinkPanel({
  link,
  busy,
  failed,
  live,
  name,
  shortLinks,
  onPick,
}: {
  link: PageLink | null;
  busy: boolean;
  failed: string;
  live: boolean;
  /** For the saved picture's file name. */
  name: string;
  shortLinks: string;
  onPick: (blockId: string | null) => void;
}) {
  const [picked, setPicked] = useState('');
  return (
    <div className="flex flex-col gap-4" aria-busy={busy}>
      <SelectField
        label="Where it opens"
        value={picked}
        onChange={(event) => {
          setPicked(event.target.value);
          onPick(event.target.value || null);
        }}
      >
        <option value="">The top of the page</option>
        {(link?.sections ?? []).map((section) => (
          <option key={section.id} value={section.id}>
            {section.label}
          </option>
        ))}
      </SelectField>
      {failed ? <Banner tone="err" title={failed} /> : null}
      {link && !failed ? (
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={link.qr}
            alt="QR code for this link"
            width={144}
            height={144}
            data-page-qr
            className="border-lv-line rounded-app-md size-36 shrink-0 border bg-white"
          />
          <div className="flex min-w-0 flex-1 basis-52 flex-col gap-3">
            <code className="text-app-small break-all" data-page-link>
              {link.href}
            </code>
            <div className="flex flex-wrap gap-2">
              <CopyAddress address={link.href} url={link.href} />
              <a
                href={link.qr}
                download={`${name}-qr-code.svg`}
                className={buttonClasses('outline')}
              >
                Download QR code
              </a>
            </div>
          </div>
        </div>
      ) : failed ? null : (
        <p role="status" className="text-lv-text-2 m-0">
          Making the link…
        </p>
      )}
      <p className="text-app-small text-lv-text-2 m-0">
        {live ? '' : 'It works once you publish this page. '}
        Printing it? Use the QR code of a{' '}
        <Link
          href={shortLinks}
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          short link
        </Link>
        , so you can change where it opens later.
      </p>
    </div>
  );
}
