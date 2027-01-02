// check_design (docs/AGENTS.md): the design check (src/lib/design-check.ts)
// on a site's draft, for an AI agent to run after building or changing a
// page and before it sends the creator to Publish. It reads only: each
// finding names the tool and setting that fixes it, and the agent fixes
// with the tools it already has, in the draft.
import { defineMcpTool } from '@buildbase/sdk/mcp';
import { checkDesign, type CheckedPage } from '../design-check.ts';
import { readDesign } from '../design.ts';
import { storedFile } from '../files.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** The file id at the end of an uploaded picture's address, if it is one. */
const fileIdOf = (address: string) =>
  /\/files\/([0-9a-f-]{36})$/.exec(address)?.[1] ?? null;

/** What the check can't see, said once with every answer. */
export const CHECK_DESIGN_LEAVES =
  'This reads the draft’s settings. It can’t see the page drawn: after fixing, look at the page on a phone and a computer (the creator’s preview) for words that run out of their card, sections on top of each other, pictures cut badly, and whether the page looks like this creator.';

export const checkDesignTool = defineMcpTool<never, AgentContext>({
  name: 'check_design',
  title: 'Check a page’s design',
  description: describeTool(
    'Looks over a page’s design and lists what to fix, such as words that are hard to read or a photo that is too small.',
    'reads',
    'each finding has a severity (high, medium, low), where it is (path, section_id) and the tool and setting that fix it; ready is true when no high or medium finding is left. It looks for words that don’t read on their colour (the page’s, a section’s own or the name’s); the creator’s photo small or blurry, or the words round it too small or ending in a doubled separator; a badge pinned over a section’s words; link words that don’t say where they go; a picture described by its file name, or not at all where no words sit beside it; a custom style that hides the keyboard’s focus outline; a page written in another alphabet but set to a Latin language; no line saying who the creator is, no links to their own profiles or no title for sharing; too many fonts; and the page left in Levuche’s starting look. It reads the draft’s settings, not the drawn page. check_custom_css checks CSS that isn’t saved yet, and publish_site whether the page is ready to publish.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    const access = await openSite(ctx, site_id);
    const { site, store } = access;
    const [theme, allPages] = await Promise.all([
      store.theme(site.id),
      store.pages(site.id),
    ]);
    const shown = allPages.filter((page) => !page.removed);
    const pages: CheckedPage[] = await Promise.all(
      shown.map(async (page) => ({
        path: page.path ?? '',
        blocks: (await store.blocks(page.id)).map((block) => ({
          id: block.id,
          type: block.type,
          props: (block.props ?? {}) as Record<string, unknown>,
        })),
      }))
    );
    // The photo's file size, for the one picture the check asks about.
    const widths = new Map<string, number | null>();
    const db = ctx.custom.db;
    for (const page of pages)
      for (const block of page.blocks) {
        const avatar = block.props.avatar;
        if (block.type !== 'creator-header' || typeof avatar !== 'string')
          continue;
        const id = fileIdOf(avatar);
        if (!id || widths.has(avatar)) continue;
        const file = await storedFile(db, id);
        widths.set(avatar, file?.width ? file.width : null);
      }
    const home = shown.find((page) => page.isHome);
    const findings = checkDesign({
      design: readDesign(theme),
      pages,
      shareTitle: home?.shareTitle ?? null,
      pictureWidth: (address) => widths.get(address) ?? null,
    });
    const count = (severity: string) =>
      findings.filter((one) => one.severity === severity).length;
    return {
      site_id,
      counts: {
        high: count('high'),
        medium: count('medium'),
        low: count('low'),
      },
      findings,
      ready: count('high') + count('medium') === 0,
      also_look: CHECK_DESIGN_LEAVES,
    };
  },
});
