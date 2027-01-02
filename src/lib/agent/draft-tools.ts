// The tools an AI agent changes a page's draft with (docs/AGENTS.md): the
// sections it can add, what each one takes, and adding, changing, removing
// and ordering sections. They act as the creator, like the editor does
// (siteAccess, then SITE_EDIT), but check strictly: a setting the section
// doesn't have, or a value that doesn't fit, is an error the agent can fix,
// where the editor keeps a half-typed value in the draft. Nothing here
// publishes: the creator presses Publish in Levuche.
import {
  defineMcpTool,
  McpToolError,
  type McpToolContext,
} from '@buildbase/sdk/mcp';
import {
  blockInfo,
  blockParts,
  PARTS,
  parseFontRef,
  settingsToJsonSchema,
  type JsonSchema,
  type SettingField,
} from '@levuche/ui';
import {
  blockPanel,
  emptyHides,
  isEditorBlock,
  isSellingBlock,
  sellsHere,
  keepsEmpty,
  isPlayerBlock,
  LINK_BLOCKS,
  newBlockProps,
  OFFERED_BLOCKS,
  ownFontNaming,
  pictureAddresses,
  readyProps,
  saveProblem,
  savedProps,
  richDocsAsText,
  settingsProblems,
  unsetShows,
} from '../blocks.ts';
import { type AgentChange, type Block, MAX_BLOCKS } from '../db.ts';
import {
  CONTACT_NOTES,
  contactKind,
  countWords,
  textLimit,
} from '../field-limits.ts';
import { fileUrl, isFileId, keptFiles } from '../files.ts';
import {
  ANSWERS_MANAGE,
  formWebhookChanged,
  WEBHOOK_NOT_ALLOWED,
} from '../forms.ts';
import { withoutKey } from '../section-keys.ts';
import { SELLING_CHOICES } from '../section-menu.ts';
import { ownFontNames, readDesign } from '../design.ts';
import { ownFontProblems, withOwnFontsNamed } from '../own-font-refs.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import {
  fontLimitProblem,
  pageCatalogueFonts,
  sectionCatalogueFonts,
} from '../page-fonts.ts';
import { sellOf } from '../selling/gates.ts';
import { sellingVisible } from '../selling/switches.ts';
import { sectionHelpHref } from '../section-help.ts';
import { appUrl, galleryUrl } from '../site.ts';
import { hasStyleChecks, styleWarnings } from '../style-checks.ts';
import {
  attentionMovedWords,
  attentionPicked,
  attentionTakenFrom,
  withoutAttention,
} from '../attention.ts';
import { stylePresetStore } from '../style-preset-store.ts';
import { overrides, presetKeys } from '../style-presets.ts';
import { fillFromLink, readAnswer, readForAgent } from './link-fill.ts';
import {
  agentActor,
  type AgentContext,
  findPage,
  inputOf,
  openDraft,
  openSite,
  pathInput,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** What a picture field takes from an agent. */
export const PICTURE_NOTE =
  'Only a picture this site already has: an address from upload_picture, or one from get_page that starts with the app’s /files/ address.';

const sectionIdInput = {
  type: 'string',
  description: 'The section’s id, from get_page.',
} as const;

const settingsInput = {
  type: 'object',
  description:
    'The section’s settings, by name, as get_section_schema gives them.',
} as const;

type Ctx = McpToolContext<AgentContext>;
type Site = Awaited<ReturnType<typeof openSite>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The sections offered here: those Levuche has the keys for. */
const offeredNow = () => {
  const without = withoutKey(process.env);
  return OFFERED_BLOCKS.filter((type) => !without.includes(type));
};

function sectionType(type: unknown) {
  if (
    typeof type !== 'string' ||
    !isEditorBlock(type) ||
    withoutKey(process.env).includes(type)
  )
    throw new McpToolError(
      'Levuche doesn’t offer that section. Call list_sections for the ones it does.',
      { code: 'invalid_arguments' }
    );
  return type;
}

/**
 * A section type an agent may add to this site, or the tool's error: any
 * the editor offers, and a selling section only on a page whose selling is
 * visible (sellingVisible), as the catalog lists it.
 */
function addableType(site: Site | null, type: unknown) {
  if (typeof type === 'string' && isSellingBlock(type)) {
    if (
      !site ||
      !sellingVisible(site.site, process.env) ||
      withoutKey(process.env).includes(type)
    )
      throw new McpToolError(CREATOR_SELLING_WORDS.agent.notOnThisPage, {
        code: 'invalid_arguments',
      });
    return type;
  }
  return sectionType(type);
}

/** The settings an agent sent, as an object, and with nulls (to remove) apart. */
function sentSettings(settings: unknown) {
  if (settings === undefined) return { set: {}, cleared: [] as string[] };
  if (!isRecord(settings))
    throw new McpToolError('Send settings as an object.', {
      code: 'invalid_arguments',
    });
  const set: Record<string, unknown> = {};
  const cleared: string[] = [];
  for (const [name, value] of Object.entries(settings))
    if (value === null) cleared.push(name);
    else set[name] = value;
  return { set, cleared };
}

/**
 * The problems with pictures an agent sent: each one must be a picture
 * kept for this site, or one the section already showed.
 */
async function pictureProblems(
  ctx: Ctx,
  site: Site,
  type: string,
  sent: Record<string, unknown>,
  before: Record<string, unknown> = {}
): Promise<string[]> {
  const had = new Set(pictureAddresses(type, before));
  const prefix = fileUrl(appUrl, '');
  const wanted = pictureAddresses(type, sent).filter((url) => !had.has(url));
  const ids = wanted.map((url) =>
    url.startsWith(prefix) ? url.slice(prefix.length) : ''
  );
  const kept = await keptFiles(
    ctx.custom.db,
    site.site.id,
    ids.filter(isFileId)
  );
  return wanted
    .filter((_, i) => !kept.has(ids[i]))
    .map(
      (url) =>
        `The picture ${JSON.stringify(url.slice(0, 120))} isn’t one this site has. ${PICTURE_NOTE}`
    );
}

/**
 * A setting sent as null that shows none when empty (emptyHides, B1), such
 * as a membership card's period, is saved empty rather than removed: left
 * out, the section would write its own words again.
 */
function withEmptied(
  type: string,
  sent: { set: Record<string, unknown>; cleared: string[] }
) {
  const emptied = sent.cleared.filter((name) => emptyHides(type, name));
  if (!emptied.length) return sent;
  return {
    set: {
      ...sent.set,
      ...Object.fromEntries(emptied.map((name) => [name, ''])),
    },
    cleared: sent.cleared.filter((name) => !emptied.includes(name)),
  };
}

/**
 * Whether what was sent could name a font: a section's own font, a text
 * style or rich text. Only then is the page's design read for its fonts.
 */
const namesFonts = (sent: Record<string, unknown>) =>
  'font' in sent ||
  'headingFont' in sent ||
  /"family"|\\?"type\\?":\s*\\?"font\\?"/.test(JSON.stringify(sent));

/** Checks what an agent sent and gives back what to save. */
async function checked(
  ctx: Ctx,
  site: Site,
  type: string,
  sent: { set: Record<string, unknown>; cleared: string[] },
  before: Record<string, unknown> = {}
) {
  sent = withEmptied(type, sent);
  // A rich text document sent as an object is saved as its JSON (app#1151).
  sent = { ...sent, set: richDocsAsText(type, sent.set) };
  // One of the page's own uploaded fonts, sent by its name (C11): saved
  // the way each setting keeps it, and refused when the page hasn't got it.
  const own = namesFonts(sent.set)
    ? ownFontNames(readDesign(await site.store.theme(site.site.id)))
    : [];
  sent = { ...sent, set: withOwnFontsNamed(sent.set, own) };
  // Emptying a setting is checked like sending one: a setting the section
  // hasn't got, or one only the creator sets (a product, its price), is
  // refused either way.
  const problems = [
    ...settingsProblems(
      type,
      {
        ...sent.set,
        ...Object.fromEntries(sent.cleared.map((name) => [name, null])),
      },
      before
    ),
    ...(await pictureProblems(ctx, site, type, sent.set, before)),
    ...(namesFonts(sent.set)
      ? ownFontProblems(sent.set, own, (font) => Boolean(parseFontRef(font)))
      : []),
  ];
  const merged: Record<string, unknown> = { ...before, ...sent.set };
  for (const name of sent.cleared) delete merged[name];
  const saved = savedProps(type, merged);
  // An agent has its person's role: a webhook is owner and admins only.
  if (
    saved &&
    formWebhookChanged(type, before, saved) &&
    !site.can(ANSWERS_MANAGE)
  )
    problems.push(WEBHOOK_NOT_ALLOWED);
  // A setting that's too long is named already; otherwise say why.
  if (!saved && !problems.length) problems.push(saveProblem(type, merged));
  if (problems.length || !saved)
    throw new McpToolError(`The section wasn’t saved. ${problems.join(' ')}`, {
      code: 'invalid_settings',
      details: { problems },
    });
  return saved;
}

/** Notes the change for the Publish sheet, as made by this agent. */
async function noteChange(
  ctx: Ctx,
  site: Site,
  change: Omit<AgentChange, 'changedAt' | 'clientId'>
) {
  const actor = agentActor(ctx);
  await site.store.recordAgentChange(site.site.id, {
    ...change,
    clientId: actor.clientId ?? 'unknown',
    userId: actor.userId,
  });
}

/**
 * Catch the eye stays on one section of a page (ui#319, #785): once a
 * change gives `block` a shine or a wiggle it didn't have, every other
 * section of the page that has one loses it, and the answer says so with
 * their ids in `attention_moved_from`.
 */
async function keepAttentionOn(
  ctx: Ctx,
  site: Site,
  pageId: string,
  block: { id: string },
  before: Record<string, unknown>,
  after: Record<string, unknown>
) {
  if (!attentionPicked(before, after)) return {};
  const sections = (await site.store.blocks(pageId)).map((one) =>
    one.id === block.id ? { ...one, props: after } : one
  );
  const taken = attentionTakenFrom(sections, block.id);
  if (!taken.length) return {};
  for (const other of taken) {
    await site.store.updateBlock(other.id, withoutAttention(other.props));
    await noteChange(ctx, site, {
      pageId,
      blockId: other.id,
      blockType: other.type,
      action: 'changed',
    });
  }
  return {
    attention_moved_from: taken.map((other) => other.id),
    attention_note: attentionMovedWords(taken.length),
  };
}

/** A section as tools answer with it. */
/**
 * The section's style warnings on the page's colours (styleWarnings), as
 * `style_warnings` beside the answer when there are any. The design is
 * only read when the section has a style group a check reads.
 */
async function styleWarningsOf(
  site: Awaited<ReturnType<typeof openDraft>>,
  props: unknown
) {
  if (!hasStyleChecks(props)) return {};
  const design = readDesign(await site.store.theme(site.site.id));
  const warnings = styleWarnings(props, design);
  return warnings.length ? { style_warnings: warnings } : {};
}

/** What a section with a picked product is told about its sale (#1039). */
const PICKED_NOT_CHECKED =
  'A product is picked. Whether this section is on sale, or what it still needs, is in get_selling_status.';

function sectionAnswer(block: Block) {
  return {
    section_id: block.id,
    type: block.type,
    position: block.position,
    settings: block.props,
    // Required settings still empty: the section stays off the live page
    // until they're filled.
    still_needs: readyProps(block.type, block.props).missing,
    // A selling section is never put on sale by a draft tool (#193), and
    // a picked product isn't a sale: only the selling checks know whether
    // it sells, so with one picked the answer says so and names the tool
    // that reads them, never `on_sale: true` (#1039).
    ...(sellsHere(block)
      ? sellOf(block.props) === undefined
        ? { on_sale: false }
        : { product_picked: true, sale: PICKED_NOT_CHECKED }
      : {}),
  };
}

/** A section of this site by id, with its page, or the tool's error. */
async function findSection(site: Site, sectionId: unknown) {
  if (typeof sectionId !== 'string')
    throw new McpToolError('section_id is text, from get_page.', {
      code: 'invalid_arguments',
    });
  const pageId = await site.store.blockPage(sectionId);
  const block = pageId
    ? (await site.store.blocks(pageId)).find((b) => b.id === sectionId)
    : undefined;
  if (!pageId || !block)
    throw new McpToolError(
      'No section with that section_id on this site. Call get_page for the current ones.',
      { code: 'not_found' }
    );
  return { pageId, block };
}

/**
 * What a section a pasted link adds does on a live page, which runs no
 * script (LINK_BLOCKS): a player plays on the page itself once a visitor
 * presses its cover (ui 0.30.0, #1223); a calendar, tickets or a booking
 * page can't show inside the page there.
 */
const ON_LIVE_PAGE = {
  player:
    'Plays on the page itself once a visitor presses its cover; nothing loads from its site until then.',
  anyLink:
    'A link from a player it knows plays on the page itself once a visitor presses its cover. A Twitch video opens on Twitch instead, and any other link shows as a link.',
  amazonMusic:
    'Plays on the page itself once a visitor presses its cover. Takes an album, song or playlist link; an artist’s page or a podcast has no player, so add those as a link.',
  link: 'Shows as a link or button that opens it; it shows inside the page only in the editor for now.',
} as const;

const onLivePage = (type: string) =>
  type === 'link-embed'
    ? ON_LIVE_PAGE.anyLink
    : type === 'amazon-music-embed'
      ? ON_LIVE_PAGE.amazonMusic
      : isPlayerBlock(type)
        ? ON_LIVE_PAGE.player
        : ON_LIVE_PAGE.link;

/** One section type, as list_sections and get_section_catalog name it. */
function sectionSummary(type: (typeof OFFERED_BLOCKS)[number]) {
  return {
    type,
    name: blockPanel(type)?.label ?? type,
    shows: blockInfo(type)?.summary ?? '',
    ...((LINK_BLOCKS as readonly string[]).includes(type)
      ? { on_live_page: onLivePage(type) }
      : {}),
  };
}

/**
 * The settings a section type takes, as JSON Schema: its content settings
 * and its look, from @levuche/ui, the same source the website's gallery
 * (levuche.com/components) shows.
 */
export function sectionSettingsSchema(type: string) {
  const panel = blockPanel(type)!;
  return schemaOf([...panel.settings, ...panel.look]);
}

const schemaOf = (fields: readonly SettingField[]) =>
  limitedProperties(
    fields,
    settingsToJsonSchema(fields, { notes: { picture: PICTURE_NOTE } })
  );

/** More choices than this are named once, or left out of a short answer. */
const MANY_CHOICES = 12;

/** A group of a section's own that only says how it looks, as buttonStyle. */
const isStyleGroup = (field: SettingField) =>
  field.type === 'group' && field.panel === 'style';

/**
 * What a section holds, without how it looks: the look every section takes
 * is most of its schema and the same each time, and too much of it for an
 * agent to read for every section (#1498). A look group inside a list, as a
 * collection's items have, points to the section's own instead.
 */
export function sectionContentSchema(type: string): LimitedSchema {
  const { settings, look } = blockPanel(type)!;
  const shared = schemaOf(look).properties ?? {};
  const pointed = (schema: LimitedSchema): LimitedSchema => ({
    ...schema,
    // A long list of names, as the icons are, needs no second one in words.
    ...(schema.enum && schema.enum.length > MANY_CHOICES && schema.description
      ? { description: schema.description.replace(/ ?Options: .*$/, '') }
      : {}),
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([name, one]) => [
              name,
              one.type === 'object' &&
              JSON.stringify(one.properties) ===
                JSON.stringify(shared[name]?.properties)
                ? {
                    type: 'object',
                    description: `Takes what the section’s own ${name} takes, which get_section_schema gives with look true.`,
                  }
                : pointed(one),
            ])
          ),
        }
      : {}),
    ...(schema.items ? { items: pointed(schema.items) } : {}),
  });
  const schema = pointed(
    schemaOf(settings.filter((field) => !isStyleGroup(field)))
  );
  // Not closed: the look settings go in settings too.
  delete schema.additionalProperties;
  return saidOnce(schema);
}

/** A group this long, in characters of JSON, is spelled out only once. */
const SAY_ONCE_OVER = 600;

/**
 * The same schema with each long group spelled out the first time and
 * pointed to by its name after that: a text style is 2 KB, and a section
 * has one for each kind of words it draws (#1498).
 */
export function saidOnce(schema: LimitedSchema): LimitedSchema {
  const seen = new Map<string, string>();
  const walk = (one: LimitedSchema, path: string): LimitedSchema => {
    if (!one.properties) return each(one, path);
    const key = JSON.stringify([one.properties, one.required]);
    const first = seen.get(key);
    if (first) {
      const rest = { ...one };
      delete rest.properties;
      delete rest.required;
      delete rest.additionalProperties;
      return {
        ...rest,
        description: [one.description, `The same settings as ${first}.`]
          .filter(Boolean)
          .join(' '),
      };
    }
    if (path && key.length > SAY_ONCE_OVER) seen.set(key, path);
    return each(one, path);
  };
  const each = (one: LimitedSchema, path: string): LimitedSchema => ({
    ...one,
    ...(one.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(one.properties).map(([name, inner]) => [
              name,
              walk(inner, path ? `${path}.${name}` : name),
            ])
          ),
        }
      : {}),
    ...(one.items ? { items: walk(one.items, `${path}[]`) } : {}),
  });
  return walk(schema, '');
}

/** The settings sectionContentSchema leaves out, by name. */
function sectionLook(type: string) {
  const { settings, look } = blockPanel(type)!;
  const own = settings.filter(isStyleGroup).map((field) => field.name);
  const words = look.find((field) => field.name === 'textStyles');
  return {
    same_for_every_section: look
      .map((field) => field.name)
      .filter((name) => name !== 'textStyles'),
    this_section: [...own, ...(words ? ['textStyles'] : [])],
    ...(words?.type === 'group'
      ? { text_styles_for: words.fields.map((field) => field.name) }
      : {}),
    next: 'These go in settings too. Call get_section_schema with look true to read what they take. Those in same_for_every_section are the same for every type, so read them once.',
  };
}

/** A setting in a few words, for the list of every section. */
function inBrief(schema: LimitedSchema): string {
  if (schema.enum)
    return schema.enum.length > MANY_CHOICES
      ? 'choice'
      : schema.enum.join(' | ');
  if (schema.type === 'array')
    return `list of ${schema.items ? inBrief(schema.items) : 'values'}`;
  if (schema.type === 'object')
    return `{ ${Object.keys(schema.properties ?? {}).join(', ')} }`;
  return schema.type === 'string'
    ? 'text'
    : schema.type === 'boolean'
      ? 'true or false'
      : String(schema.type ?? 'value');
}

/** A section's own settings by name, each in a few words. */
function settingsInBrief(type: string) {
  const { properties = {}, required = [] } = sectionContentSchema(type);
  return Object.fromEntries(
    Object.entries(properties).map(([name, schema]) => [
      name,
      `${inBrief(schema)}${required.includes(name) ? ', required' : ''}`,
    ])
  );
}

/** How a font setting names one of the page's own fonts (ownFontNaming). */
const OWN_FONT_NOTES = {
  name: 'A free font as "g:" and its id, such as "g:inter" (list_fonts), a device font’s list (get_design’s font_list), or one of the page’s own uploaded fonts, by its name (get_design’s own_fonts).',
  ref: '"heading" or "text" for the page’s own two, a device or free font as list_fonts gives it, such as "book" or "g:inter", or one of the page’s own uploaded fonts, as "u:" and its name (get_design’s own_fonts).',
} as const;

/** JSON Schema with a string's most characters, which ui's type leaves out. */
type LimitedSchema = JsonSchema & {
  maxLength?: number;
  properties?: Record<string, LimitedSchema>;
  items?: LimitedSchema;
};

/** `schema` (an object's) with each of `fields` limited, at any depth. */
function limitedProperties(
  fields: readonly SettingField[],
  schema: LimitedSchema
): LimitedSchema {
  const properties = schema.properties;
  if (!properties) return schema;
  return {
    ...schema,
    properties: Object.fromEntries(
      Object.entries(properties).map(([name, property]) => {
        const field = fields.find((f) => f.name === name);
        return [name, field ? limitedSetting(field, property) : property];
      })
    ),
  };
}

/**
 * A setting's schema with the most characters it takes (TEXT_LIMITS, #261)
 * as maxLength and in its description, since some AI apps drop the
 * keyword, and what an email or phone setting holds. The tools check both
 * again (settingsProblems).
 */
function limitedSetting(
  field: SettingField,
  schema: LimitedSchema
): LimitedSchema {
  if (field.type === 'group') return limitedProperties(field.fields, schema);
  if (field.type === 'list' && schema.items)
    return {
      ...schema,
      items: field.fields
        ? limitedProperties(field.fields, schema.items)
        : limitedSetting(
            {
              name: field.name,
              label: field.itemLabel ?? 'Item',
              type: field.of ?? 'text',
            } as SettingField,
            schema.items
          ),
    };
  // A font setting also takes one of the page's own uploaded fonts, which
  // no list of options can name: say how, and don't close the list. The
  // fonts themselves are list_fonts': some 90, too many for each setting
  // that takes one (#1498).
  const own = ownFontNaming(field);
  if (own)
    return {
      ...Object.fromEntries(
        Object.entries(schema).filter(([keyword]) => keyword !== 'enum')
      ),
      description: [field.help, OWN_FONT_NOTES[own]].filter(Boolean).join(' '),
    };
  const limit = textLimit(field);
  if (limit === undefined || schema.type !== 'string') return schema;
  // A rich text field (app#1151) counts its words, not its JSON: ui's
  // schema already says so, with room for the document.
  if (field.type === 'longText' && field.rich) return schema;
  const kind = contactKind(field);
  const unset = unsetShows(field);
  const empty = keepsEmpty(field);
  return {
    ...schema,
    maxLength: limit,
    description: [
      schema.description,
      kind ? CONTACT_NOTES[kind] : undefined,
      unset
        ? `Left out, it shows “${unset}” in the page’s language. Send "" or null to show none.`
        : empty
          ? 'Leave it out, or send "" or null, to show none.'
          : undefined,
      `At most ${countWords(limit)} characters.`,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/**
 * The selling sections for one site (#186, #193), when its selling is
 * visible (sellingVisible), as the editor's Add a section lists them: an
 * agent may add one, never on sale. Nothing for a site outside the selling
 * pilot, or when no site_id is given. `withSettings` adds each one's
 * settings, for get_section_catalog.
 */
async function sellingSections(
  ctx: Ctx,
  siteId: unknown,
  withSettings = false
) {
  if (siteId === undefined) return {};
  const site = await openSite(ctx, siteId);
  if (!sellingVisible(site.site, process.env)) return {};
  const without = withoutKey(process.env);
  const offered = SELLING_CHOICES.filter(
    (choice) => !without.includes(choice.type)
  );
  return {
    selling_sections: offered.map((choice) => ({
      type: choice.type,
      name: choice.label,
      shows: choice.hint,
      can_add: true,
      note: CREATOR_SELLING_WORDS.agent.canAdd,
      ...(withSettings ? { settings: settingsInBrief(choice.type) } : {}),
    })),
  };
}

const catalogSiteInput = {
  ...siteIdInput,
  description:
    'Optional: the site_id from list_sites, to also list the selling sections that site shows.',
} as const;

const schemaSiteInput = {
  ...siteIdInput,
  description:
    'Optional: the site_id from list_sites, needed for a selling section’s settings.',
} as const;

/**
 * The parts a section draws, by the stable names ui gives them (ui#305),
 * with what each one is and the selector its custom style reaches it by
 * (#735). Shared parts a section can draw from its look (its badge, its
 * live status) are listed too.
 */
export function sectionParts(type: string) {
  return blockParts(type).map((name) => ({
    name,
    selector: `[data-part='${name}']`,
    what: PARTS[name],
  }));
}

export const listSections = defineMcpTool<never, AgentContext>({
  name: 'list_sections',
  title: 'List the sections I can add',
  description: describeTool(
    'Shows the kinds of section a Levuche page can hold, such as links, pictures, videos and forms, and what each is for.',
    'reads',
    'each has its type, name and what it shows. get_section_catalog is the same list with each one’s settings in a few words, and get_section_schema has one type’s settings in full. The sections already on a page are in get_page. With a site_id, also lists that site’s selling sections, if it has any.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: catalogSiteInput },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    return {
      sections: offeredNow().map(sectionSummary),
      ...(await sellingSections(ctx, site_id)),
    };
  },
});

/**
 * The section's help page on levuche.com (#471), as the editor's "Help with
 * this section" opens: its sample, every way it can look and how to use it.
 * Nothing for a section with no page yet.
 */
function sectionHelp(type: string): { help_url?: string } {
  const href = sectionHelpHref(galleryUrl, type);
  return href ? { help_url: href } : {};
}

export const getSectionSchema = defineMcpTool<never, AgentContext>({
  name: 'get_section_schema',
  title: 'Read what a section takes',
  description: describeTool(
    'Shows what one kind of section, such as a price list, can hold and how it can look.',
    'reads',
    "answers JSON Schema: each setting’s name, what it holds and which are required, and the parts the section draws, by the stable names its customCss setting can reach as [data-part='name']. How it looks (colours, fonts, text styles, background, space, shadow) comes only with look true: look_settings names what that adds, most of it the same for every section. help_url is the section’s help page on levuche.com, with a sample and how to use it. A section with required settings left empty is saved in the draft but stays off the live page. Every type’s settings in brief are in get_section_catalog, and the settings a section on the page has now in get_page."
  ),
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', description: 'A type from list_sections.' },
      look: {
        type: 'boolean',
        description:
          'true adds every setting for how the section looks. Left out, only what it holds.',
      },
      site_id: schemaSiteInput,
    },
    required: ['type'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const args = inputOf(input, ['type', 'look', 'site_id']);
    if (args.look !== undefined && typeof args.look !== 'boolean')
      throw new McpToolError('look is true or false.', {
        code: 'invalid_arguments',
      });
    const type = addableType(
      isSellingBlock(String(args.type)) && args.site_id !== undefined
        ? await openSite(ctx, args.site_id)
        : null,
      args.type
    );
    return {
      type,
      name: blockPanel(type)!.label,
      ...(args.look
        ? { settings: saidOnce(sectionSettingsSchema(type)) }
        : {
            settings: sectionContentSchema(type),
            look_settings: sectionLook(type),
          }),
      parts: sectionParts(type),
      ...sectionHelp(type),
    };
  },
});

export const getSectionCatalog = defineMcpTool<never, AgentContext>({
  name: 'get_section_catalog',
  title: 'Read every section and its settings',
  description: describeTool(
    'Shows every kind of section at once, with a few words on what each one can hold.',
    'reads',
    'each has its type, name, what it shows and the settings it takes. get_section_schema has one type’s settings in full: each one’s limits, how the section can look and the parts it draws. list_sections is the shorter list, without settings. With a site_id, also lists that site’s selling sections, if it has any.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: catalogSiteInput },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id } = inputOf(input, ['site_id']);
    return {
      sections: offeredNow().map((type) => ({
        ...sectionSummary(type),
        settings: settingsInBrief(type),
        ...sectionHelp(type),
      })),
      ...(await sellingSections(ctx, site_id, true)),
    };
  },
});

/**
 * Refuses a section's settings that would give its page more free font
 * families than it can load (app#1138): the design's, the other sections'
 * and these.
 */
async function checkFontLimit(
  site: Site,
  pageId: string,
  props: Record<string, unknown>,
  sectionId?: string
) {
  if (!sectionCatalogueFonts(props).length) return;
  const design = readDesign(await site.store.theme(site.site.id));
  const others = (await site.store.blocks(pageId)).filter(
    (one) => one.id !== sectionId
  );
  const problem = fontLimitProblem(
    pageCatalogueFonts(design, [...others, { props }])
  );
  if (problem) throw new McpToolError(problem, { code: 'invalid_arguments' });
}

export const addSection = defineMcpTool<never, AgentContext>({
  name: 'add_section',
  title: 'Add a section to a page draft',
  description: describeTool(
    'Adds a new section to a page, such as links, a gallery, a video or a contact form.',
    'draft',
    'goes at the end of the page, or at position (from 0). The answer gives its section_id. Settings left out start empty, except that a link card or player reads its link for a title, picture or cover it wasn’t sent, and a section that shows something from another site (a GitHub profile, repository or contributions, an npm package, a Twitch channel, newest videos, posts or episodes) is read from its link right away: the answer has read_now, or not_read with why. The section stays off the live page while a required setting is empty. A selling section is added without a product: pick_product puts one in it, in the draft, and buyers get it only once the creator offers it to them, in Levuche. A section already on the page is changed with update_section and moved with reorder_sections.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
      type: { type: 'string', description: 'A type from list_sections.' },
      settings: settingsInput,
      position: {
        type: 'integer',
        minimum: 0,
        description: 'Where on the page, from 0. Leave out for the end.',
      },
    },
    required: ['site_id', 'type'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    // It reads the section's link from its own site (link-fill.ts).
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, path, type, settings, position } = inputOf(input, [
      'site_id',
      'path',
      'type',
      'settings',
      'position',
    ]);
    const site = await openDraft(ctx, site_id);
    const page = await findPage(site, path);
    const kind = addableType(site, type);
    if (
      position !== undefined &&
      (typeof position !== 'number' ||
        !Number.isInteger(position) ||
        position < 0)
    )
      throw new McpToolError('position is a whole number from 0.', {
        code: 'invalid_arguments',
      });
    const saved = await checked(
      ctx,
      site,
      kind,
      sentSettings(settings),
      newBlockProps(kind)
    );
    await checkFontLimit(site, page.id, saved);
    // A link card or player reads its link, as a pasted one does.
    const read = await fillFromLink(ctx, site.site.id, kind, saved);
    // One that shows another site's details is read now, as the editor's
    // button does, so it has something to show and Publish doesn't wait.
    const shown = await readForAgent(ctx, site.site.id, kind, read.props);
    const block = await site.store.addBlock(page.id, kind, shown.props);
    if (!block)
      throw new McpToolError(
        `A page holds up to ${MAX_BLOCKS} sections. Remove one first.`,
        { code: 'page_full' }
      );
    if (position !== undefined) await site.store.moveBlock(block.id, position);
    await noteChange(ctx, site, {
      pageId: page.id,
      blockId: block.id,
      blockType: kind,
      action: 'added',
    });
    const moved = await keepAttentionOn(
      ctx,
      site,
      page.id,
      block,
      {},
      shown.props
    );
    const added = (await site.store.blocks(page.id)).find(
      (b) => b.id === block.id
    );
    return {
      site_id,
      section: sectionAnswer(added ?? block),
      ...(await styleWarningsOf(site, (added ?? block).props)),
      ...moved,
      ...(read.filled
        ? {
            read_from_link:
              'The title, picture and other details it was missing were read from its link. Change any with update_section.',
          }
        : {}),
      ...readAnswer(shown),
      ...(isSellingBlock(kind)
        ? {
            note: CREATOR_SELLING_WORDS.saleCard.addedByAssistant,
            next: CREATOR_SELLING_WORDS.agent.added,
          }
        : {}),
    };
  },
});

export const updateSection = defineMcpTool<never, AgentContext>({
  name: 'update_section',
  title: 'Change a section in the draft',
  description: describeTool(
    'Changes a section that is already on a page: its words, links, pictures or look.',
    'draft',
    'settings left out stay as they are; a setting sent as null is emptied. A section that shows something from another site (a GitHub profile, a channel’s newest videos) is read again when its link changes, or when it hasn’t been read yet. When a style group’s colours wouldn’t read, such as button words too close to their fill, the answer has style_warnings; the change is saved all the same. Catch the eye (attention) plays on one section per page: giving a section a shine or a wiggle takes it off any other, and the answer lists those in attention_moved_from. add_section adds a new section, pick_product changes the product a selling section shows, and set_design changes the look of the whole site.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      section_id: sectionIdInput,
      settings: settingsInput,
    },
    required: ['site_id', 'section_id', 'settings'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    // It reads the section's link from its own site (link-fill.ts).
    openWorldHint: true,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, section_id, settings } = inputOf(input, [
      'site_id',
      'section_id',
      'settings',
    ]);
    const site = await openDraft(ctx, site_id);
    const { pageId, block } = await findSection(site, section_id);
    if (settings === undefined)
      throw new McpToolError('Send the settings to change.', {
        code: 'invalid_arguments',
      });
    const saved = await checked(
      ctx,
      site,
      block.type,
      sentSettings(settings),
      block.props
    );
    await checkFontLimit(site, pageId, saved, block.id);
    // Read again when its link changed, or when nothing was read yet.
    const shown = await readForAgent(ctx, site.site.id, block.type, saved);
    // Saved only over the version just read, so a change the creator made
    // a moment ago isn't overwritten without a word.
    const result = await site.store.updateBlockIf(
      block.id,
      shown.props,
      block.updatedAt
    );
    if (!result.ok)
      throw new McpToolError(
        result.reason === 'changed'
          ? 'The section changed while you were saving. Read it again with get_page and send the change again.'
          : 'That section was just removed. Call get_page for the current ones.',
        { code: result.reason === 'changed' ? 'conflict' : 'not_found' }
      );
    await noteChange(ctx, site, {
      pageId,
      blockId: block.id,
      blockType: block.type,
      action: 'changed',
    });
    const moved = await keepAttentionOn(
      ctx,
      site,
      pageId,
      block,
      block.props,
      shown.props
    );
    const now = (await site.store.blocks(pageId)).find(
      (b) => b.id === block.id
    );
    return {
      site_id,
      section: sectionAnswer(now ?? { ...block, props: shown.props }),
      ...(await styleWarningsOf(site, now?.props ?? shown.props)),
      ...moved,
      ...readAnswer(shown),
    };
  },
});

export const removeSection = defineMcpTool<never, AgentContext>({
  name: 'remove_section',
  title: 'Remove a section from the draft',
  description: describeTool(
    'Takes one section off a page, with the words and pictures in it. A section that was never published can’t be brought back.',
    'Levuche doesn’t ask first, because visitors still see the section until the site is published.',
    'until the creator publishes, discard_draft_changes can bring a section back as it is on the live page; no tool brings back one that was never published. remove_page takes a whole page off.'
  ),
  inputSchema: {
    type: 'object',
    properties: { site_id: siteIdInput, section_id: sectionIdInput },
    required: ['site_id', 'section_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, section_id } = inputOf(input, ['site_id', 'section_id']);
    const site = await openDraft(ctx, site_id);
    const { pageId, block } = await findSection(site, section_id);
    await site.store.removeBlock(block.id);
    await noteChange(ctx, site, {
      pageId,
      blockId: block.id,
      blockType: block.type,
      action: 'removed',
    });
    return { site_id, removed: { section_id: block.id, type: block.type } };
  },
});

export const reorderSections = defineMcpTool<never, AgentContext>({
  name: 'reorder_sections',
  title: 'Put a page’s sections in order',
  description: describeTool(
    'Changes the order of the sections on a page, from top to bottom.',
    'draft',
    'takes every section_id of the page exactly once, as get_page gives them, in the new order; a list with one missing is refused. arrange_sections places sections side by side on one screen’s grid instead.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      path: pathInput,
      section_ids: {
        type: 'array',
        items: { type: 'string' },
        description: 'Every section id of the page, top to bottom.',
      },
    },
    required: ['site_id', 'section_ids'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, path, section_ids } = inputOf(input, [
      'site_id',
      'path',
      'section_ids',
    ]);
    const site = await openDraft(ctx, site_id);
    const page = await findPage(site, path);
    const blocks = await site.store.blocks(page.id);
    const ids = Array.isArray(section_ids) ? section_ids : [];
    const current = new Set(blocks.map((b) => b.id));
    if (
      !Array.isArray(section_ids) ||
      ids.length !== current.size ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => typeof id !== 'string' || !current.has(id))
    )
      throw new McpToolError(
        'Send every section id of this page exactly once. Call get_page for the current ones.',
        { code: 'invalid_arguments' }
      );
    await site.store.orderBlocks(page.id, ids as string[]);
    await noteChange(ctx, site, {
      pageId: page.id,
      blockId: null,
      blockType: null,
      action: 'reordered',
    });
    return { site_id, section_ids: ids };
  },
});

export const listStylePresets = defineMcpTool<never, AgentContext>({
  name: 'list_style_presets',
  title: 'List a page’s style presets',
  description: describeTool(
    'Shows the looks the creator saved to use again on other sections.',
    'reads',
    'each style preset has its preset_id, name, the section type it fits, its settings and the section_ids that follow it. A section that follows a preset and sets a look setting its own way lists it under own_settings. Presets belong to one site, and only the creator makes them, in Levuche. apply_style_preset gives one to a section. The look of the whole site is in get_design.'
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
    const site = await openSite(ctx, site_id);
    const presets = await stylePresetStore(ctx.custom.db, {
      workspaceId: site.site.workspaceId,
    }).list(site.site.id);
    const pages = await site.store.pages(site.site.id);
    const blocks = (
      await Promise.all(pages.map((page) => site.store.blocks(page.id)))
    ).flat();
    return {
      site_id,
      presets: presets.map((preset) => ({
        preset_id: preset.id,
        name: preset.name,
        type: preset.type,
        settings: preset.props,
        sections: preset.sections.map((id) => {
          const block = blocks.find((b) => b.id === id);
          return {
            section_id: id,
            own_settings: block
              ? overrides(preset.type, block.props, preset.props)
              : [],
          };
        }),
      })),
    };
  },
});

export const applyStylePreset = defineMcpTool<never, AgentContext>({
  name: 'apply_style_preset',
  title: 'Give a section a style preset',
  description: describeTool(
    'Gives a section one of the creator’s saved looks. Its words and links stay as they are.',
    'draft',
    'the section follows the preset (list_style_presets): its look settings become the preset’s, and later changes to the preset reach it. Only a preset of the same section type. Send preset_id null to stop following; the section keeps the look it has. update_section changes a look by hand.'
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      section_id: sectionIdInput,
      preset_id: {
        type: ['string', 'null'],
        description: 'The preset_id from list_style_presets, or null.',
      },
    },
    required: ['site_id', 'section_id', 'preset_id'],
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  requiredScopes: [SCOPES.edit],
  async execute(input, ctx) {
    const { site_id, section_id, preset_id } = inputOf(input, [
      'site_id',
      'section_id',
      'preset_id',
    ]);
    const site = await openDraft(ctx, site_id);
    const { pageId, block } = await findSection(site, section_id);
    const presets = stylePresetStore(ctx.custom.db, {
      workspaceId: site.site.workspaceId,
    });
    if (preset_id === null) {
      await presets.link(block.id, null);
      return { site_id, section: sectionAnswer(block), preset_id: null };
    }
    const preset =
      typeof preset_id === 'string' ? await presets.get(preset_id) : null;
    if (!preset || preset.siteId !== site.site.id)
      throw new McpToolError(
        'No style preset with that preset_id on this site. Call list_style_presets.',
        { code: 'not_found' }
      );
    if (preset.type !== block.type)
      throw new McpToolError(
        `That preset is for ${preset.type} sections, and this one is ${block.type}.`,
        { code: 'invalid_arguments' }
      );
    const saved = await checked(
      ctx,
      site,
      block.type,
      // The preset's look; a look setting it leaves unset is emptied.
      {
        set: preset.props,
        cleared: presetKeys(block.type).filter(
          (key) =>
            preset.props[key] === undefined && block.props[key] !== undefined
        ),
      },
      block.props
    );
    const result = await site.store.updateBlockIf(
      block.id,
      saved,
      block.updatedAt
    );
    if (!result.ok)
      throw new McpToolError(
        result.reason === 'changed'
          ? 'The section changed while you were saving. Read it again with get_page and try again.'
          : 'That section was just removed. Call get_page for the current ones.',
        { code: result.reason === 'changed' ? 'conflict' : 'not_found' }
      );
    await presets.link(block.id, preset.id);
    await noteChange(ctx, site, {
      pageId,
      blockId: block.id,
      blockType: block.type,
      action: 'changed',
    });
    return {
      site_id,
      preset_id: preset.id,
      section: sectionAnswer({ ...block, props: saved }),
    };
  },
});

/** The section tools: the three that read need sites:read, the rest sites:edit. */
export const draftTools = [
  listSections,
  getSectionSchema,
  getSectionCatalog,
  addSection,
  updateSection,
  removeSection,
  reorderSections,
  listStylePresets,
  applyStylePreset,
];
