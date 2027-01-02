// suggest_font_pairs (app#1154, docs/AGENTS.md): font pairs an AI agent can
// offer the creator for their page, from its letters, its look and the mood
// they ask for. It reads only: the agent shows the pairs, and applies the
// one the creator picks with set_design's font_pair.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import { pageWords, type CheckedPage } from '../design-check.ts';
import { readDesign } from '../design.ts';
import { suggestFontPairs } from '../font-pairing.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** The most pairs an answer offers. */
const MAX_PAIRS = 5;

export const suggestFontPairsTool = defineMcpTool<never, AgentContext>({
  name: 'suggest_font_pairs',
  title: 'Suggest font pairs for a page',
  description: describeTool(
    'Suggests fonts that go well together and suit the page’s language and mood, such as calm, playful or elegant.',
    'reads',
    'each pair is a free font for headings and one for words, best first: pairs with the letters the page needs (its language, or the script most of its words are in, as Hindi, Arabic or Japanese), suited to the mood and to the page’s look. Each has why it fits, words in the page’s script to show in each font, and apply: what set_design takes to use it. Every font, one by one, is in list_fonts.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      mood: {
        type: 'string',
        maxLength: 80,
        description:
          'How the creator wants the page to feel, in their words, as "calm and classic".',
      },
      count: {
        type: 'integer',
        minimum: 1,
        maximum: MAX_PAIRS,
        description: `How many pairs, 1 to ${MAX_PAIRS}; 3 when left out.`,
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, mood, count } = inputOf(input, [
      'site_id',
      'mood',
      'count',
    ]);
    const problems: string[] = [];
    if (mood !== undefined && (typeof mood !== 'string' || mood.length > 80))
      problems.push('mood is a few words, at most 80 characters.');
    if (
      count !== undefined &&
      (!Number.isInteger(count) ||
        (count as number) < 1 ||
        (count as number) > MAX_PAIRS)
    )
      problems.push(`count is a whole number from 1 to ${MAX_PAIRS}.`);
    if (problems.length)
      throw new McpToolError(
        `The pairs weren’t suggested. ${problems.join(' ')}`,
        { code: 'invalid_arguments', details: { problems } }
      );
    const { site, store } = await openSite(ctx, site_id);
    const [theme, allPages] = await Promise.all([
      store.theme(site.id),
      store.pages(site.id),
    ]);
    const pages: CheckedPage[] = await Promise.all(
      allPages
        .filter((page) => !page.removed)
        .map(async (page) => ({
          path: page.path ?? '',
          blocks: (await store.blocks(page.id)).map((block) => ({
            id: block.id,
            type: block.type,
            props: (block.props ?? {}) as Record<string, unknown>,
          })),
        }))
    );
    const found = suggestFontPairs({
      design: readDesign(theme),
      words: pageWords(pages),
      mood: mood as string | undefined,
      count: (count as number | undefined) ?? 3,
    });
    return {
      site_id,
      letters: found.script,
      ...(found.moods.length ? { moods: found.moods } : {}),
      pairs: found.pairs,
      next: 'Show the creator each pair, with its sample words in its two fonts, and ask which they want. Then set_design with that pair’s apply. The draft preview shows it before they publish.',
    };
  },
});
