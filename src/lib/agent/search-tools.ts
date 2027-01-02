// search and fetch (#322, docs/AGENTS.md): the two read-only tools, named
// exactly so, that ChatGPT's deep research and company knowledge call to
// read a connected app. Built with the agent kit's defineSearchFetchTools,
// which fixes their names, result shapes, output schemas and read-only
// hints. They read the creator's own pages as the drafts have them, like
// get_page, through readableSites and siteAccess, so someone else's site is
// never found. Nothing here changes anything.
import {
  defineMcpTool,
  defineSearchFetchTools,
  McpToolError,
  type FetchedDocument,
  type McpToolContext,
  type SearchResultItem,
} from '@buildbase/sdk/mcp';
import { richTextWords, type SettingField } from '@levuche/ui';
import { blockPanel } from '../blocks.ts';
import { hasDraftChanges, type PageSnapshot, readDrafts } from '../db.ts';
import { siteAddress } from '../handle.ts';
import { type ActorSite, readableSites, siteAccess } from '../ops/access.ts';
import { linkName } from '../publish.ts';
import { appUrl } from '../site.ts';
import { type AgentContext, agentActor, inputOf, SCOPES } from './tools.ts';
import { describeTool } from './tool-words.ts';

/** The most results search answers with. */
export const MAX_RESULTS = 20;

/** The longest query search takes. */
export const MAX_QUERY_LENGTH = 500;

/** The most text fetch answers with; anything longer is cut. */
export const MAX_TEXT_LENGTH = 50_000;

/** What an id names: a page of a site, or one section of it. */
const ID = /^(page|section):([0-9a-f]{24}):([A-Za-z0-9-]{1,64})$/;

/** Words too common to search by, unless they are all the query has. */
const COMMON = new Set(
  'a an and are as at be by do does for from has have how i in is it its me my of on or our the their to was what when where which who why with you your'.split(
    ' '
  )
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lower case, without accents, so "Café" is found by "cafe". */
const folded = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '');

/** The words of a query to look for, common ones left out where others remain. */
export function queryTerms(query: string): string[] {
  const words = [
    ...new Set(
      folded(query)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
    ),
  ].slice(0, 16);
  const telling = words.filter((word) => word.length > 1 && !COMMON.has(word));
  return telling.length ? telling : words;
}

/** A field's words, in panel order: text, written-out text and links. */
function fieldLines(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): string[] {
  return fields.flatMap((field): string[] => {
    const own = value[field.name];
    switch (field.type) {
      case 'text':
      case 'link':
        return typeof own === 'string' && own.trim() ? [own.trim()] : [];
      case 'longText': {
        const words = typeof own === 'string' ? richTextWords(own).trim() : '';
        return words ? [words] : [];
      }
      case 'group':
        return isRecord(own) ? fieldLines(field.fields, own) : [];
      case 'list': {
        if (!Array.isArray(own)) return [];
        return own.flatMap((item): string[] => {
          if (field.fields)
            return isRecord(item)
              ? [fieldLines(field.fields, item).join(' · ')].filter(Boolean)
              : [];
          if (typeof item !== 'string' || !item.trim()) return [];
          const words =
            field.of === 'longText' ? richTextWords(item).trim() : item.trim();
          return words ? [words] : [];
        });
      }
      default:
        return [];
    }
  });
}

/** The settings that hold a section's own heading, in the order looked at. */
const HEADINGS = ['title', 'heading', 'name'];

/** One section's words, with its name in the editor and its own heading. */
export function sectionWords(type: string, props: unknown) {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return null;
  const lines = fieldLines(panel.settings, props);
  if (!lines.length) return null;
  const heading = HEADINGS.map((name) =>
    panel.settings.some((field) => field.name === name && field.type === 'text')
      ? props[name]
      : undefined
  )
    .find(
      (value): value is string => typeof value === 'string' && !!value.trim()
    )
    ?.trim()
    .slice(0, 80);
  return {
    name: panel.label,
    title: heading ? `${panel.label}: ${heading}` : panel.label,
    lines,
  };
}

/** A site as an agent reads it here: its details and its draft's pages. */
interface ReadSite {
  site: ActorSite;
  pages: PageSnapshot[];
}

/** The site with that id, as the creator may open it, with its draft. */
async function readSite(
  ctx: McpToolContext<AgentContext>,
  siteId: string
): Promise<ReadSite | null> {
  const access = await siteAccess(agentActor(ctx), ctx.custom.db, siteId);
  if (!access.ok) return null;
  const draft = await access.store.draft(access.site.id);
  return draft ? { site: access.site, pages: draft.pages } : null;
}

const pageTitle = (site: ActorSite, page: PageSnapshot) =>
  page.path ? `${page.title} · ${site.name}` : site.name;

/**
 * Where a page or section can be opened: the live page while the site is
 * live (at the section's jump link when it has one), else its place in
 * the Levuche editor, which only the creator's team can open.
 */
function addressOf(
  site: ActorSite,
  page: PageSnapshot,
  section?: { id: string; type: string; props: unknown }
) {
  if (site.status === 'live') {
    const anchor = section ? linkName(section.type, section.props) : '';
    return `https://${siteAddress(site.handle)}${page.path ? `/${page.path}` : ''}${anchor ? `#${anchor}` : ''}`;
  }
  return `${appUrl}/sites/${site.workspaceId}/edit${section ? `?block=${encodeURIComponent(section.id)}` : ''}`;
}

/** What every answer says about the site and page it comes from. */
const about = (site: ActorSite, page: PageSnapshot) => ({
  site_id: site.workspaceId,
  site_name: site.name,
  site_status: site.status,
  live: site.status === 'live',
  has_unpublished_changes: hasDraftChanges(site),
  read_from: 'draft',
  page_path: page.path,
  page_title: page.title,
});

/** Text cut to MAX_TEXT_LENGTH, and whether it was. */
function clipped(text: string) {
  return text.length > MAX_TEXT_LENGTH
    ? { text: `${text.slice(0, MAX_TEXT_LENGTH - 1)}…`, truncated: true }
    : { text, truncated: false };
}

/** A page's sections that have words, in order. */
const sectionsOf = (page: PageSnapshot) =>
  page.blocks.flatMap((block) => {
    const words = sectionWords(block.type, block.props);
    return words ? [{ block, words }] : [];
  });

type Sections = ReturnType<typeof sectionsOf>;

/** A page's whole text: each section's name, then its words. */
const pageText = (sections: Sections) =>
  sections
    .map(({ words }) => [words.name, ...words.lines].join('\n'))
    .join('\n\n');

/** How well text matches: terms found, with a bonus for each in the title. */
function score(terms: string[], title: string, text: string) {
  const inTitle = folded(title);
  const inText = folded(text);
  let found = 0;
  let bonus = 0;
  for (const term of terms) {
    if (inTitle.includes(term)) {
      found++;
      bonus++;
    } else if (inText.includes(term)) found++;
  }
  return { found, bonus };
}

/** The creator's pages and sections whose words match, best first. */
export async function searchPages(
  query: string,
  ctx: McpToolContext<AgentContext>
): Promise<SearchResultItem[]> {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const sites = await readableSites(agentActor(ctx), ctx.custom.db);
  const drafts = await readDrafts(
    ctx.custom.db,
    sites.map((site) => site.id)
  );
  const found: (SearchResultItem & { found: number; bonus: number })[] = [];
  for (const site of sites) {
    for (const page of drafts.get(site.id)?.pages ?? []) {
      const title = pageTitle(site, page);
      const sections = sectionsOf(page);
      const pageMatch = score(terms, title, pageText(sections));
      if (pageMatch.found)
        found.push({
          id: `page:${site.workspaceId}:${page.id}`,
          title,
          url: addressOf(site, page),
          ...pageMatch,
        });
      for (const { block, words } of sections) {
        const sectionTitle = `${words.title} · ${title}`;
        const match = score(terms, words.title, words.lines.join('\n'));
        if (match.found)
          found.push({
            id: `section:${site.workspaceId}:${block.id}`,
            title: sectionTitle,
            url: addressOf(site, page, block),
            ...match,
          });
      }
    }
  }
  // Most terms found first, then most found in a title; otherwise the
  // order the creator sees: site, page, then its sections.
  return found
    .map((result, at) => ({ result, at }))
    .sort(
      (a, b) =>
        b.result.found - a.result.found ||
        b.result.bonus - a.result.bonus ||
        a.at - b.at
    )
    .slice(0, MAX_RESULTS)
    .map(({ result: { id, title, url } }) => ({ id, title, url }));
}

/** One page or section by the id search gave, as plain text; null if none. */
export async function fetchPage(
  id: string,
  ctx: McpToolContext<AgentContext>
): Promise<FetchedDocument | null> {
  const parts = ID.exec(id);
  if (!parts) return null;
  const [, kind, siteId, itemId] = parts;
  const one = await readSite(ctx, siteId);
  if (!one) return null;
  const { site, pages } = one;
  if (kind === 'page') {
    const page = pages.find((p) => p.id === itemId);
    if (!page) return null;
    const { text, truncated } = clipped(pageText(sectionsOf(page)));
    return {
      id,
      title: pageTitle(site, page),
      text,
      url: addressOf(site, page),
      metadata: {
        kind: 'page',
        ...about(site, page),
        sections: page.blocks.length,
        truncated,
      },
    };
  }
  for (const page of pages) {
    const block = page.blocks.find((b) => b.id === itemId);
    if (!block) continue;
    const words = sectionWords(block.type, block.props);
    const { text, truncated } = clipped(words?.lines.join('\n') ?? '');
    return {
      id,
      title: `${words?.title ?? block.type} · ${pageTitle(site, page)}`,
      text,
      url: addressOf(site, page, block),
      metadata: {
        kind: 'section',
        ...about(site, page),
        section_id: block.id,
        section_type: block.type,
        section_name: words?.name ?? null,
        truncated,
      },
    };
  }
  return null;
}

const [kitSearch, kitFetch] = defineSearchFetchTools<AgentContext>({
  corpus: 'pages and sections',
  maxResults: MAX_RESULTS,
  requiredScopes: [SCOPES.read],
  search: searchPages,
  fetch: fetchPage,
});

const SEARCH_TITLE = 'Search my pages';
const FETCH_TITLE = 'Read a page or section';

/**
 * The kit's search, with the app's own closed, plain input schema (the
 * kit's is zod, which the public tool list can't show), checked here.
 */
export const searchTool = defineMcpTool<never, AgentContext>({
  name: kitSearch.name,
  title: SEARCH_TITLE,
  description: describeTool(
    'Finds words on any of the creator’s Levuche pages, such as “opening hours”, and says which page and section they are in.',
    'reads',
    `searches the drafts as they read now (the same as get_page). Answers the pages and sections that match, best first and at most ${MAX_RESULTS}, each with an id (which fetch takes), a title and an address: the live page while the page is live, otherwise its place in the Levuche editor. list_sites and list_pages list every page, with no words to look for. What a page says is the creator’s own content.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'The words to look for.',
        minLength: 1,
        maxLength: MAX_QUERY_LENGTH,
        examples: ['pottery classes'],
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
  outputSchema: kitSearch.outputSchema,
  annotations: { ...kitSearch.annotations, title: SEARCH_TITLE },
  requiredScopes: kitSearch.requiredScopes,
  async execute(input, ctx) {
    const { query } = inputOf(input, ['query']);
    if (
      typeof query !== 'string' ||
      !query.trim() ||
      query.length > MAX_QUERY_LENGTH
    )
      throw new McpToolError(
        `query is text of 1 to ${MAX_QUERY_LENGTH} characters.`,
        { code: 'invalid_arguments' }
      );
    return kitSearch.execute({ query }, ctx);
  },
});

/** The kit's fetch, with the app's own input schema, as search. */
export const fetchTool = defineMcpTool<never, AgentContext>({
  name: kitFetch.name,
  title: FETCH_TITLE,
  description: describeTool(
    'Reads all the words on one page, or in one part of it.',
    'reads',
    'takes an id from search. Answers the words and links in order, with the title, the address and details (site_id, the page’s path, the section’s id and type, whether the page is live and has changes that aren’t live yet). Reads the draft, as get_page does, but gives only the words: the settings, and the section_id of each section on a page, are in get_page. A long text is cut, and the answer says so. What it says is the creator’s own content.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        description: 'An id from search.',
        pattern: ID.source,
        maxLength: 120,
        examples: [
          'section:aaaaaaaaaaaaaaaaaaaaaaaa:11111111-2222-4333-8444-555555555555',
        ],
      },
    },
    required: ['id'],
    additionalProperties: false,
  },
  outputSchema: kitFetch.outputSchema,
  annotations: { ...kitFetch.annotations, title: FETCH_TITLE },
  requiredScopes: kitFetch.requiredScopes,
  async execute(input, ctx) {
    const { id } = inputOf(input, ['id']);
    if (typeof id !== 'string' || !id.trim() || id.length > 120)
      throw new McpToolError('id is the text search gave.', {
        code: 'invalid_arguments',
      });
    return kitFetch.execute({ id: id.trim() }, ctx);
  },
});

/** The two tools; catalog.ts serves them with the others. */
export const searchFetchTools = [searchTool, fetchTool];
