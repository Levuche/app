/*
 * What changed, line by line, for the Publish screen (app#1062): each part
 * of the draft that differs from the live version (draftChanges) in a
 * creator's words, with where to look at it in the app.
 *
 * Plain data and functions with relative imports only, so node's test
 * runner loads it.
 */
import { sectionHint } from './arrange-hint.ts';
import { blockPanel } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import type { DraftChange } from './draft-changes.ts';

/** One line of What changed. */
export interface ChangeLine {
  /** The change's key (DraftChange.key), which Discard sends back. */
  key: string;
  kind: DraftChange['kind'];
  /** The part's name: a section's name in the editor, "Design"… */
  label: string;
  /** What a section holds, to tell it from another of its kind. */
  holds?: string;
  /** "Changed", "Added", "Removed", "Turned on"… */
  what: string;
  /** The page it's on, by name, on a site with several (#22). */
  page?: string;
  /**
   * Where to see it, after `/sites/<workspace>/`; null for a section
   * that's no longer on the page.
   */
  see: string | null;
}

const SCREENS: Record<string, string> = {
  phone: 'phones',
  tablet: 'tablets',
  desktop: 'computers',
};

/** The lines for `changes`, in their order: `draft` and `live` as sinceLive gives them. */
export function changeLines(
  changes: readonly DraftChange[],
  draft: SiteSnapshot,
  live: SiteSnapshot
): ChangeLine[] {
  const blocks = (snapshot: SiteSnapshot) =>
    new Map(
      snapshot.pages.flatMap((page) =>
        page.blocks.map((block) => [block.id, block] as const)
      )
    );
  const now = blocks(draft);
  const before = blocks(live);
  const pages = (snapshot: SiteSnapshot) =>
    new Map(snapshot.pages.map((page) => [page.id, page]));
  const pageNow = pages(draft);
  const pageBefore = pages(live);
  const several = draft.pages.length > 1 || live.pages.length > 1;
  return changes.map((change): ChangeLine => {
    const its =
      pageNow.get(change.pageId ?? '') ?? pageBefore.get(change.pageId ?? '');
    const line = (label: string, see: string | null, what = 'Changed') => ({
      key: change.key,
      kind: change.kind,
      label,
      what,
      ...(several && its && !change.kind.startsWith('page')
        ? { page: its.title }
        : {}),
      see,
    });
    // The editor opens Home; another page is named.
    const editor = its?.path ? `edit?page=${its.id}` : 'edit';
    switch (change.kind) {
      case 'section-added':
      case 'section-changed':
      case 'section-removed': {
        const removed = change.kind === 'section-removed';
        const block = (removed ? before : now).get(change.blockId ?? '');
        const type = block?.type ?? change.blockType ?? '';
        const holds = sectionHint(block?.props).holds;
        return {
          ...line(
            blockPanel(type)?.label ?? (type || 'A section'),
            removed ? null : `edit?block=${change.blockId}`,
            removed
              ? 'Removed'
              : change.kind === 'section-added'
                ? 'Added'
                : 'Changed'
          ),
          ...(holds ? { holds } : {}),
        };
      }
      case 'order':
        return line('Order of sections', editor);
      case 'arrangement':
        return line(
          `Arrangement on ${SCREENS[change.screen ?? ''] ?? 'one screen'}`,
          editor
        );
      case 'frame':
        return line(
          'Layout on tablets and computers',
          its?.path ? `${editor}&tab=design` : 'edit?tab=design'
        );
      case 'page-added':
        return line(`${its?.title ?? 'A page'} page`, editor, 'Added');
      case 'page-removed':
        return line(`${its?.title ?? 'A page'} page`, null, 'Removed');
      case 'home':
        return line(`${its?.title ?? 'A page'} is Home`, 'edit');
      case 'page-order':
        return line('Order of pages', 'edit');
      case 'page': {
        const page = pageNow.get(change.pageId ?? '');
        const was = pageBefore.get(change.pageId ?? '');
        const renamed = page?.title !== was?.title;
        const search = page?.hidden !== was?.hidden;
        if (page?.path) {
          const parts = [
            renamed ? 'name' : '',
            page.path !== was?.path ? 'address' : '',
          ].filter(Boolean);
          return line(
            `${page.title} page${parts.length ? `: ${parts.join(' and ')}` : ''}`,
            editor,
            search ? (page.hidden ? 'Hidden' : 'Shown in the menu') : 'Changed'
          );
        }
        return line(
          renamed && search
            ? 'Page name and search engines'
            : search
              ? 'Search engines'
              : 'Page name',
          renamed ? 'settings?open=name#name' : 'settings?open=more#search'
        );
      }
      case 'design':
        return line('Design', 'edit?tab=design');
      case 'footer':
        return line('Footer', 'settings?open=footer#footer');
      case 'policy-links':
        return line('Policy links', 'settings?open=policies#policies');
      case 'sharing':
        return line(
          'Search and sharing words',
          its?.path ? editor : 'settings?open=sharing#sharing'
        );
      case 'sharing-look':
        return line(
          'Sharing picture, site icon and browser bar colour',
          'settings?open=sharing#sharing'
        );
      case 'tag-links':
        return line(
          'Link tagging',
          'settings?open=more#tags',
          draft.settings?.tagLinks ? 'Turned on' : 'Turned off'
        );
    }
  });
}

/** A line in a few words, for a sentence: "Header (Sam Rivera)". */
export const lineName = (line: Pick<ChangeLine, 'label' | 'holds' | 'page'>) =>
  `${line.holds ? `${line.label} (${line.holds})` : line.label}${line.page ? ` on ${line.page}` : ''}`;
