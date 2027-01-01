/*
 * The help guides as Buildbase docs (#469): what scripts/sync-help-docs.mjs
 * writes for each guide in docs/help/, so levuche.com/docs/guides shows the
 * same words as the app's Help screen, never a hand copy.
 *
 * Pure functions only (no fetch, no disk), so `npm test` checks them
 * (src/lib/help-docs.test.ts) and the script stays a thin loop of API calls.
 * The sync copies: it never rewords a guide, so a guide that says "coming
 * soon" says so on the website too.
 */
import { readGuide } from './help.ts';

/** The docs folder the guides go in: levuche.com/docs/guides/<slug>. */
export const DOCS_FOLDER = { name: 'Guides', slug: 'guides' } as const;

/**
 * The tag on every doc the sync made. The sync only ever changes a doc that
 * carries it, so a doc written by hand in the same folder is left alone.
 * Not public, so the website doesn't list it with the page's tags.
 */
export const SYNCED_TAG = { title: 'Synced', slug: 'synced' } as const;

/**
 * Whether a doc is one the copy made, so it may update it.
 *
 * Buildbase saves the `synced` tag on a doc but leaves it out of the doc's
 * `tags` when the doc is read (seen 23 Dec 2026, in dev and production:
 * every guide read back with `tags: []`, while a list filtered by the tag
 * returned all of them). Going by `tags` alone, the copy took each guide
 * for one written by hand and never updated it. So the docs that carry
 * the tag are asked for by a filter (`syncedIds`), and `tags` still counts
 * where Buildbase does return it.
 */
export function isSynced(
  row: { _id?: unknown; id?: unknown; tags?: unknown },
  tagId: string | null,
  syncedIds: ReadonlySet<string>
): boolean {
  if (!tagId) return false;
  const idOf = (value: unknown): string =>
    value && typeof value === 'object'
      ? String(
          (value as { _id?: unknown; id?: unknown })._id ??
            (value as { id?: unknown }).id
        )
      : String(value ?? '');
  if (syncedIds.has(idOf(row))) return true;
  return Array.isArray(row.tags) && row.tags.map(idOf).includes(tagId);
}

/**
 * The guide slugs in `SOURCES` order, read from the text of
 * src/lib/help-guides.ts (it imports `.md` files, which only the Next.js
 * build can load). help-docs.test.ts checks this against the file.
 */
export function guideOrder(helpGuidesSource: string): string[] {
  const block = /const SOURCES = \{([\s\S]*?)\n\}/.exec(helpGuidesSource);
  if (!block) throw new Error('No SOURCES list in help-guides.ts');
  const slugs: string[] = [];
  for (const line of block[1].split('\n')) {
    const entry = /^\s*'?([a-z0-9]+(?:-[a-z0-9]+)*)'?\s*[:,]/.exec(line);
    if (entry) slugs.push(entry[1]);
  }
  return slugs;
}

/** What's switched on here that some guides are about (buildbase-config.ts). */
export interface GuideSwitches {
  agentsOn: boolean;
  /** The deploy's `COURSES`, read when the app is built. */
  coursesOn: boolean;
}

/** Whether a guide shows here: some only where what they're about is on. */
export function guideShown(
  slug: string,
  { agentsOn, coursesOn }: GuideSwitches
): boolean {
  if (slug === 'ai-agents') return agentsOn;
  if (slug === 'courses') return coursesOn;
  return true;
}

/** The guides to copy: every one that shows here. */
export function guidesToSync(order: string[], on: GuideSwitches): string[] {
  return order.filter((slug) => guideShown(slug, on));
}

/** `![words](pictures/name.png)` on a line of its own, as help.ts reads it. */
const PICTURE =
  /^!\[([^\]]*\S[^\]]*)\]\((?:\.\/)?pictures\/([a-z0-9]+(?:-[a-z0-9]+)*\.png)\)$/;
const GUIDE_LINK =
  /^(?:\.\/)?([a-z0-9]+(?:-[a-z0-9]+)*)\.md(?:#([A-Za-z0-9_-]+))?$/;
const FRAGMENT = /^#([A-Za-z0-9_-]+)$/;
const APP_PATH = /^\/(?![/\\])[A-Za-z0-9._~/-]*(?:#[A-Za-z0-9_-]+)?$/;
const FENCE = /^ {0,3}(```+|~~~+)/;

/**
 * levuche.com prefixes every heading id in a doc with `md-` (rehype-sanitize
 * in its markdown.ts), and builds the rest the same way as the app's
 * `headingId` for plain headings, so `#buy-your-page` becomes
 * `#md-buy-your-page`.
 */
const websiteFragment = (id: string) => `#md-${id}`;

export interface LinkContext {
  /** The app's address for this environment, with no trailing slash. */
  appUrl: string;
  /** The guides being copied: a link to any other goes to the app's Help. */
  synced: ReadonlySet<string>;
}

/** Where a guide's link goes on levuche.com. Anything else is kept. */
export function docHref(href: string, context: LinkContext): string {
  const fragment = FRAGMENT.exec(href);
  if (fragment) return websiteFragment(fragment[1]);
  const guide = GUIDE_LINK.exec(href);
  if (guide) {
    const [, slug, id] = guide;
    if (!context.synced.has(slug)) {
      return `${context.appUrl}/help/${slug}${id ? `#${id}` : ''}`;
    }
    return `/docs/${DOCS_FOLDER.slug}/${slug}${id ? websiteFragment(id) : ''}`;
  }
  if (APP_PATH.test(href)) return `${context.appUrl}${href}`;
  return href;
}

/** Rewrites every `](href)` in a line, leaving `code spans` alone. */
function rewriteLinks(line: string, context: LinkContext): string {
  return line
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.startsWith('`')
        ? part
        : part.replace(
            /\]\(([^)\s]+)\)/g,
            (_, href: string) => `](${docHref(href, context)})`
          )
    )
    .join('');
}

/** The picture file names a guide uses, in order, each once. */
export function picturesIn(source: string): string[] {
  const names = new Set<string>();
  let inFence = false;
  for (const line of source.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence;
    const picture = !inFence && PICTURE.exec(line.trim());
    if (picture) names.add(picture[2]);
  }
  return [...names];
}

export interface DocInput {
  slug: string;
  /** The guide's Markdown, as in docs/help/<slug>.md. */
  source: string;
  /** Its place in the folder: 1, 2, 3 … */
  order: number;
  /** The short app commit the guide was copied from. */
  appVersion?: string;
  links: LinkContext;
  /** A picture's public address, by its file name. */
  pictureUrl: (name: string) => string;
}

export interface SyncedDoc {
  slug: string;
  title: string;
  description: string;
  /** Front matter (docs/DOCS.md on levuche.com), then the guide's body. */
  content: string;
  seo: { title: string; description: string; keywords: string[] };
  pictures: string[];
}

/** One guide as the doc the sync writes. */
export function guideDoc(input: DocInput): SyncedDoc {
  const guide = readGuide(input.slug, input.source);
  const lines = input.source.replace(/\r\n?/g, '\n').split('\n');
  // The `# ` title is the doc's title field, which the website draws as h1.
  const titleAt = lines.findIndex((line) => /^ {0,3}# /.test(line));
  if (titleAt !== -1) lines.splice(titleAt, 1);
  let inFence = false;
  const body = lines.map((line) => {
    if (FENCE.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    const picture = PICTURE.exec(line.trim());
    if (picture) return `![${picture[1]}](${input.pictureUrl(picture[2])})`;
    return rewriteLinks(line, input.links);
  });
  const front = [
    '---',
    `order: ${input.order}`,
    'kind: how-to',
    ...(input.appVersion ? [`appVersion: ${input.appVersion}`] : []),
    '---',
    '',
  ];
  const content = `${[...front, ...body]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
  const description = guide.summary || guide.title;
  return {
    slug: input.slug,
    title: guide.title,
    description,
    content,
    seo: {
      title: guide.title,
      description,
      keywords: ['Levuche', 'help', guide.title],
    },
    pictures: picturesIn(input.source),
  };
}

/**
 * Whether two doc bodies say the same, ignoring the `appVersion:` line, so a
 * deploy that changed no guide changes no doc.
 */
export function sameContent(a: string | null | undefined, b: string): boolean {
  const plain = (text: string) =>
    text
      .replace(/\r\n?/g, '\n')
      .replace(/^appVersion:.*\n/m, '')
      .trim();
  return plain(a ?? '') === plain(b);
}

/**
 * A picture's asset name in Buildbase: its file name and the start of its
 * SHA-256, so a new picture is a new asset and an unchanged one is reused.
 */
export function pictureAssetName(name: string, sha256: string): string {
  return `help-${name.replace(/\.png$/, '')}-${sha256.slice(0, 12)}.png`;
}
