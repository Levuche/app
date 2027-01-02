// Every tool and prompt an AI agent gets at /mcp, in one list that needs no
// secrets: stack.ts serves it, and GET /api/agent/tools publishes it for
// people to read (levuche.com/agents/tools), so the page can't list a tool
// the server doesn't serve or miss one it does (docs/AGENTS.md). The Levuche
// team's own tools are a second list, served only at /mcp-team and never
// published.
import {
  buildMcpToolCatalog,
  selectBuiltinTools,
  type McpToolInfo,
} from '@buildbase/sdk/mcp';
import { checkDesignTool } from './check-design-tool.ts';
import { suggestFontPairsTool } from './font-pair-tool.ts';
import { designTools } from './design-tools.ts';
import { discardTools } from './discard-tools.ts';
import { draftTools } from './draft-tools.ts';
import { GROUP_SCOPES, getRequest } from './held.ts';
import { linkPolicyTools } from './link-policy-actions.ts';
import { liveTools } from './live-actions.ts';
import { deleteTools, manageTools } from './manage-actions.ts';
import { listTeam, teamTools } from './team-actions.ts';
import { buyTool } from './buy-action.ts';
import { uploadPicture } from './picture-tool.ts';
import { pageTools } from './page-tools.ts';
import { policyTools } from './policy-tools.ts';
import { productTools } from './product-tools.ts';
import { agentPrompts } from './prompts.ts';
import { publishSite } from './publish-tool.ts';
import { searchFetchTools } from './search-tools.ts';
import { sellingTools } from './selling-tools.ts';
import { showcaseStoryTools } from './showcase-story-tools.ts';
import { showcaseTools } from './showcase-tools.ts';
import { leadTools } from './lead-tools.ts';
import { siteTools } from './site-tools.ts';
import { statsTools } from './stats-tools.ts';
import { describeTool } from './tool-words.ts';
import { readTools, SCOPES } from './tools.ts';

/** Where the MCP server answers. */
export const MCP_PATH = '/mcp';

/**
 * Where the Levuche team's own MCP server answers: everything /mcp serves
 * and `internalTools`. Only someone on the team gets in (stack.ts).
 */
export const TEAM_MCP_PATH = '/mcp-team';

/**
 * The server as it names itself: on `initialize`, in its server card at
 * /mcp/server-card, and in mcp-listing/server.json for the MCP Registry
 * (catalog.test.ts checks the three agree). The description fits the
 * registry's 100 characters, so the card doesn't cut it short. The title,
 * website and icon are the registry entry's: the SDK's `serverInfo` takes a
 * name and a version only. levuche.com's card copies the version, title,
 * description and icon (Levuche/website, src/lib/agent-discovery.ts):
 * change both together.
 */
export const MCP_SERVER = {
  name: 'levuche',
  title: 'Levuche',
  version: '0.1.1',
  description:
    'Build and edit your Levuche creator page. Changes stay in your draft until you press Publish.',
  websiteUrl: 'https://levuche.com/agents',
  icons: [
    {
      src: 'https://levuche.com/levuche-icon-512.png',
      mimeType: 'image/png',
      sizes: ['512x512'],
    },
  ],
} as const;

/** The app's own tools, the same list for every account. */
export const agentTools = [
  ...readTools,
  ...searchFetchTools,
  ...pageTools,
  ...draftTools,
  ...discardTools,
  ...designTools,
  checkDesignTool,
  suggestFontPairsTool,
  ...policyTools,
  ...sellingTools,
  ...productTools,
  ...siteTools,
  ...statsTools,
  uploadPicture,
  publishSite,
  ...liveTools,
  ...linkPolicyTools,
  ...manageTools,
  ...deleteTools,
  listTeam,
  ...teamTools,
  buyTool,
  getRequest,
];

/**
 * The Levuche team's own tools: showcases, showcase stories and leads. They
 * are served at TEAM_MCP_PATH only, so /mcp neither lists them nor knows
 * their names, and the public catalog leaves them out. Each one still
 * checks who is calling (isStaff, isShowcasePublisher). A new tool for the
 * team goes here, never in `agentTools`.
 */
export const internalTools = [
  ...showcaseTools,
  ...showcaseStoryTools,
  ...leadTools,
];

/** What the team's server serves: every public tool and the team's own. */
export const teamServerTools = [...agentTools, ...internalTools];

/**
 * Buildbase's built-in tools the app serves: only the creator's own
 * profile. The rest act on workspaces, billing and selling outside the
 * app's rules (an agent never buys, sells or refunds: #193), so they stay
 * off; catalog.test.ts fails if one of those is ever served.
 */
export const BUILTIN_TOOLS = ['get_user_profile'] as const;

/** What the app says of a built-in tool: the kit's words don't say how it
 * differs from the app's own tools. */
const BUILTIN_WORDS: Record<(typeof BUILTIN_TOOLS)[number], string> = {
  get_user_profile: describeTool(
    'Shows which Levuche account the assistant is connected to, such as the person’s name and email.',
    'reads',
    'their pages are in list_sites, and everyone who works on one page is in list_team.'
  ),
};

/**
 * The built-in tools as the app serves them: the kit's own, in the app's
 * words. stack.ts serves these, and a tool with a built-in's name takes its
 * place.
 */
export const builtinTools = selectBuiltinTools({
  include: [...BUILTIN_TOOLS],
}).map((tool) => ({
  ...tool,
  description:
    BUILTIN_WORDS[tool.name as keyof typeof BUILTIN_WORDS] ?? tool.description,
}));

/** The groups the tool page shows, in order. */
export const TOOL_GROUPS = {
  pages: 'Pages',
  sections: 'Sections',
  design: 'Design and sharing',
  media: 'Pictures and links',
  policies: 'Policies',
  selling: 'Store',
  live: 'Your live page',
  manage: 'Making and changing pages',
  delete: 'Deleting pages',
  team: 'Your team',
  billing: 'Buying',
  account: 'Account',
} as const;
type Group = keyof typeof TOOL_GROUPS;

const GROUP_OF: Record<string, Group> = {
  list_sites: 'pages',
  get_page: 'pages',
  list_pages: 'pages',
  add_page: 'pages',
  copy_page: 'pages',
  update_page: 'pages',
  remove_page: 'pages',
  put_back_page: 'pages',
  search: 'pages',
  fetch: 'pages',
  list_versions: 'pages',
  list_short_links: 'pages',
  list_form_answers: 'pages',
  get_page_stats: 'pages',
  publish_site: 'pages',
  list_draft_changes: 'pages',
  discard_draft_changes: 'pages',
  put_back_discarded_changes: 'pages',
  list_sections: 'sections',
  get_section_schema: 'sections',
  get_section_catalog: 'sections',
  add_section: 'sections',
  update_section: 'sections',
  remove_section: 'sections',
  reorder_sections: 'sections',
  list_style_presets: 'sections',
  apply_style_preset: 'sections',
  get_design: 'design',
  list_fonts: 'design',
  set_design: 'design',
  upload_font: 'design',
  remove_font: 'design',
  set_page_layout: 'design',
  arrange_sections: 'design',
  set_sharing: 'design',
  check_custom_css: 'design',
  check_design: 'design',
  suggest_font_pairs: 'design',
  upload_picture: 'media',
  read_link_card: 'media',
  get_selling_status: 'selling',
  list_products: 'selling',
  get_product: 'selling',
  save_product: 'selling',
  upload_product_file: 'selling',
  prepare_release: 'selling',
  pick_product: 'selling',
  publish_draft: 'live',
  rollback_version: 'live',
  set_offline: 'live',
  set_hidden_from_search: 'live',
  create_short_link: 'live',
  change_short_link: 'live',
  set_footer: 'policies',
  publish_policy: 'live',
  set_policy_on_live_page: 'live',
  create_site: 'manage',
  change_address: 'manage',
  set_preview_link: 'manage',
  ask_to_look_again: 'manage',
  delete_site: 'delete',
  restore_site: 'delete',
  list_team: 'team',
  invite_to_team: 'team',
  change_team_role: 'team',
  remove_from_team: 'team',
  withdraw_invitation: 'team',
  buy_site: 'billing',
  get_request: 'live',
  get_user_profile: 'account',
};

/** A tool's group: the policy tools by name, the rest from GROUP_OF. */
export const toolGroup = (name: string): Group | undefined =>
  GROUP_OF[name] ?? (name.includes('polic') ? 'policies' : undefined);

type ToolWithSchema = McpToolInfo & {
  inputSchema?: unknown;
  requiredScopes?: string[];
};

const NO_ARGUMENTS = { type: 'object', properties: {} } as const;

/**
 * A tool's arguments as JSON Schema. Buildbase's built-in tools carry a zod
 * schema instead (get_user_profile takes none), which isn't JSON: they show
 * as taking no arguments.
 */
function jsonSchemaOf(schema: unknown) {
  const value = schema as { type?: unknown; properties?: unknown } | undefined;
  return value?.type === 'object' &&
    typeof value.properties === 'object' &&
    value.properties !== null
    ? value
    : NO_ARGUMENTS;
}

/**
 * The public catalog: every tool with what it does, whether it changes
 * anything, the permission it needs and the arguments it takes, and the
 * prompts. Holds nothing about any creator.
 */
export function agentToolCatalog(mcpUrl: string) {
  const tools: ToolWithSchema[] = [...agentTools, ...builtinTools];
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const entries = buildMcpToolCatalog(tools, {
    categorize: (tool) => toolGroup(tool.name),
    categoryOrder: Object.keys(TOOL_GROUPS),
  });
  return {
    mcp_url: mcpUrl,
    scopes: {
      [SCOPES.read]: 'Read the creator’s pages, drafts and settings.',
      [SCOPES.edit]:
        'Change the creator’s drafts. Nothing goes live until the creator publishes.',
      [GROUP_SCOPES.live]:
        'Publish, go back to another version, take a page offline or hide it from search, make or change short links, and publish policies or put them on the live page. The creator chooses in Levuche whether each one waits for them to confirm (the default) or happens at once.',
      [GROUP_SCOPES.manage]:
        'Make a new page, change a page’s address, make or end its preview link, and ask the Levuche team to look again at a paused page. Ask or Allow, as above.',
      [GROUP_SCOPES.delete]:
        'Delete a page, which can be brought back for 30 days, and bring a deleted page back. Ask or Allow, as above.',
      [GROUP_SCOPES.team]:
        'See who works on a page, invite someone, change a teammate’s role, remove a teammate or withdraw an invitation. The owner and admins only, never the page’s owner or the creator themselves. Ask or Allow, as above.',
      [GROUP_SCOPES.billing]:
        'Ask the creator to buy a page so it can go live. It always waits for them: they confirm and pay on the checkout page themselves.',
    },
    groups: TOOL_GROUPS,
    tools: entries.map((entry) => {
      const tool = byName.get(entry.name);
      return {
        name: entry.name,
        title: entry.title ?? entry.name,
        description: entry.description,
        group: entry.category ?? null,
        read_only: entry.readOnly,
        destructive: entry.destructive,
        idempotent: entry.idempotent,
        open_world: entry.openWorld,
        scopes: tool?.requiredScopes ?? [],
        input_schema: jsonSchemaOf(tool?.inputSchema),
      };
    }),
    prompts: agentPrompts.map((prompt) => ({
      name: prompt.name,
      title: prompt.title ?? prompt.name,
      description: prompt.description ?? '',
      arguments: (prompt.arguments ?? []).map((argument) => ({
        name: argument.name,
        description: argument.description ?? '',
        required: Boolean(argument.required),
      })),
    })),
  };
}
