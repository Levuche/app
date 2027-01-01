// What the built-in AI can do on a page: our own agent tools (the ones /mcp
// serves, src/lib/agent/), held to the page the person has open. The AI
// never names the site or the page, so nothing it reads can send it to
// another, and it has no tool that publishes, buys, sells, invites or
// deletes. Each call still goes through the tool's own checks as the
// signed-in person (siteAccess), and is listed for them at Publish.
import { McpToolError } from '@buildbase/sdk/mcp';
import { setDesign } from '../agent/design-tools.ts';
import {
  addSection,
  getSectionSchema,
  removeSection,
  reorderSections,
  updateSection,
} from '../agent/draft-tools.ts';
import { blockPanel, isSellingBlock } from '../blocks.ts';
import type { ChatTool, ToolCall } from './chat.ts';

/** The agent id the built-in AI's changes are kept under (agent_changes). */
export const BUILT_IN_AI = 'levuche-ai';

type Schema = {
  type?: unknown;
  title?: unknown;
  description?: string;
  maxLength?: number;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  [key: string]: unknown;
};

/** What set_design offers the AI: the look, without the rare settings. */
const DESIGN_SETTINGS = [
  'look',
  'scheme',
  'font',
  'body_font',
  'heading_font',
  'font_pair',
  'language',
  'text_size',
  'buttons_and_links',
  'page',
  'background',
  'section_gap',
  'card_corners',
  'button_corners',
  'entrance',
];

/** Backgrounds that need more than their name. */
const PLAIN_BACKGROUNDS = [
  'plain',
  'glow',
  'fade',
  'gradient',
  'dots',
  'grid',
  'grain',
  'stars',
  'dots-glow',
];

/**
 * Settings the AI isn't told of: where answers are sent on to, which a
 * person sets in Settings, and the fine details of a card, a swiping row or
 * a pop-up, which cost more to read on every call than they're worth. The
 * person still has them all in the editor.
 */
const LEFT_OUT = new Set([
  'webhook',
  'opens',
  'iconSvg',
  'nofollow',
  'covers',
  'line',
  'lineWidth',
  'spread',
  'peek',
  'arrows',
  'dots',
  'perPhone',
  'perTablet',
  'perComputer',
  'titleWeight',
  'titleCase',
  'titleTint',
  'itemTitleWeight',
  'nameWeight',
  'nameCase',
  'nameTint',
  'initialsFont',
]);

/**
 * A schema as the AI reads it: without the panel's own names for settings
 * and what its description says twice. Every word here is paid for on each
 * call.
 */
export function slim(schema: Schema): Schema {
  const rest = { ...schema };
  delete rest.title;
  delete rest.maxLength;
  delete rest.additionalProperties;
  // The choices are in enum already.
  if (rest.enum && rest.description) {
    rest.description = rest.description.replace(/ ?Options: .*$/, '');
    if (!rest.description) delete rest.description;
  }
  if (rest.description) rest.description = shorter(rest.description);
  const properties =
    rest.properties &&
    Object.fromEntries(
      Object.entries(rest.properties)
        // A group it's told to read elsewhere, which it can't here.
        .filter(
          ([name, one]) =>
            !LEFT_OUT.has(name) && !/with look true/.test(one.description ?? '')
        )
        .map(([name, one]) => [name, slim(one)])
    );
  return {
    ...rest,
    ...(properties ? { properties } : {}),
    ...(rest.items ? { items: slim(rest.items) } : {}),
  };
}

/** Long notes that many settings repeat, said once in a few words. */
const shorter = (words: string) =>
  words
    .replace(
      /(\*\*bold\*\*, \*italic\*, \[words\][^]*?between paragraphs\. )?Rich text, never HTML:[^]*?for lists\.( Markdown, or a rich text document[^]*?\(small, large or xlarge\)\.)?/,
      // words-ok: Markdown. Said to the AI, never shown to a person.
      'Markdown: **bold**, *italic*, [words](https://…), a blank line between paragraphs, "- " or "1. " for lists.'
    )
    .replace(
      /Only a picture this site already has:[^]*?\/files\/ address\./,
      'Only one that’s already on the page.'
    );

/** Whether `value` sets a webhook at any depth (slim leaves it out). */
function setsWebhook(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(setsWebhook);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(
    ([key, one]) => key === 'webhook' || setsWebhook(one)
  );
}

const without = (schema: Schema, names: readonly string[]): Schema => ({
  type: 'object',
  properties: Object.fromEntries(
    Object.entries(schema.properties ?? {}).filter(
      ([name]) => !names.includes(name)
    )
  ),
  required: (schema.required ?? []).filter((name) => !names.includes(name)),
});

const OURS = ['site_id', 'path'];

const designSchema = (): Schema => {
  const all = (setDesign.inputSchema as unknown as Schema).properties ?? {};
  return {
    type: 'object',
    properties: Object.fromEntries(
      DESIGN_SETTINGS.flatMap((name) =>
        all[name]
          ? [
              [
                name,
                slim(
                  name === 'background'
                    ? { ...all[name], enum: PLAIN_BACKGROUNDS }
                    : all[name]
                ),
              ],
            ]
          : []
      )
    ),
  };
};

const schemaOf = (tool: { inputSchema?: unknown }) =>
  without(tool.inputSchema as Schema, OURS) as Record<string, unknown>;

/** The tools as the AI is told of them. */
export const AI_TOOLS: ChatTool[] = [
  {
    name: 'get_section_schema',
    description:
      'The settings a type of section takes. Read it before you add or change a section of that type; ask for several types at once.',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'A type from the list.' },
      },
      required: ['type'],
    },
  },
  {
    name: 'add_section',
    description:
      'Adds a section to the page, at the end or at position (from 0), filled with settings.',
    parameters: schemaOf(addSection),
  },
  {
    name: 'update_section',
    description:
      'Changes some settings of one section. Settings left out stay as they are; null empties one. A list is replaced whole, so send every item it should have.',
    parameters: schemaOf(updateSection),
  },
  {
    name: 'remove_section',
    description:
      'Removes one section. Only one the person asked to remove or replace.',
    parameters: schemaOf(removeSection),
  },
  {
    name: 'reorder_sections',
    description:
      'Sets the order of the sections. Takes every section_id of the page, top to bottom.',
    parameters: schemaOf(reorderSections),
  },
  {
    name: 'set_design',
    description:
      'Changes the look of the page: colours, fonts, light or dark, background. Settings left out stay as they are.',
    parameters: designSchema(),
  },
];

/** What a tool call did, for the person watching and for the count. */
export interface Did {
  /** What the AI reads back. */
  text: string;
  failed: boolean;
  /** One line for the person, when the page changed. */
  line?: string;
  added?: true;
}

type Executes = { execute: (input: never, ctx: never) => unknown };

const nameOf = (type: unknown) =>
  (typeof type === 'string' && blockPanel(type)?.label) || 'a section';

/** The tools for one request, on one page. `ctx` is the agent tools' own. */
export function pageTools({
  siteId,
  path,
  sections,
  ctx,
}: {
  siteId: string;
  /** The open page's path: '' for the home page. */
  path: string;
  /** The page's sections now: id to type. Kept up to date here. */
  sections: Map<string, string>;
  ctx: unknown;
}) {
  const run = async (tool: Executes, input: Record<string, unknown>) =>
    (await tool.execute(
      { ...input, site_id: siteId } as never,
      ctx as never
    )) as Record<string, unknown>;
  const onPage = path ? { path } : {};

  /** Refuses a section that isn't on the open page. */
  function here(id: unknown): string {
    if (typeof id !== 'string' || !sections.has(id))
      throw new McpToolError(
        'No section with that section_id on this page. Use the ids you were given, or the ones add_section answered.',
        { code: 'not_found' }
      );
    return id;
  }

  async function call(
    name: string,
    input: Record<string, unknown>
  ): Promise<Omit<Did, 'failed'>> {
    // Never the AI's to say, whatever it sends.
    const sent = { ...input };
    for (const key of OURS) delete sent[key];
    if (setsWebhook(sent.settings))
      throw new McpToolError('Leave out webhook: the person sets it.', {
        code: 'invalid_arguments',
      });
    if (name === 'get_section_schema') {
      const type = sent.type;
      if (typeof type !== 'string' || isSellingBlock(type))
        throw new McpToolError('That isn’t one of the sections you can add.', {
          code: 'invalid_arguments',
        });
      const answer = (await getSectionSchema.execute(
        { type } as never,
        ctx as never
      )) as unknown as { settings: Schema };
      return {
        text: JSON.stringify({ type, settings: slim(answer.settings) }),
      };
    }
    if (name === 'add_section') {
      if (typeof sent.type === 'string' && isSellingBlock(sent.type))
        throw new McpToolError('Sections that sell are the person’s to add.', {
          code: 'invalid_arguments',
        });
      const made = await run(addSection, { ...sent, ...onPage });
      const id = String(made.section_id);
      sections.set(id, String(sent.type));
      return {
        text: brief(made),
        line: `Added ${nameOf(sent.type)}`,
        added: true,
      };
    }
    if (name === 'update_section') {
      const id = here(sent.section_id);
      const made = await run(updateSection, sent);
      return { text: brief(made), line: `Changed ${nameOf(sections.get(id))}` };
    }
    if (name === 'remove_section') {
      const id = here(sent.section_id);
      await run(removeSection, sent);
      const type = sections.get(id);
      sections.delete(id);
      return { text: '{"removed":true}', line: `Removed ${nameOf(type)}` };
    }
    if (name === 'reorder_sections') {
      await run(reorderSections, { ...sent, ...onPage });
      return { text: '{"reordered":true}', line: 'Changed the order' };
    }
    if (name === 'set_design') {
      const settings = Object.fromEntries(
        Object.entries(sent).filter(([key]) => DESIGN_SETTINGS.includes(key))
      );
      if (
        settings.background !== undefined &&
        !PLAIN_BACKGROUNDS.includes(String(settings.background))
      )
        throw new McpToolError(
          `background is one of ${PLAIN_BACKGROUNDS.join(', ')}.`,
          { code: 'invalid_arguments' }
        );
      await run(setDesign, settings);
      return { text: '{"saved":true}', line: 'Changed the look' };
    }
    throw new McpToolError('There is no tool with that name.', {
      code: 'invalid_arguments',
    });
  }

  return async ({ name, input }: ToolCall): Promise<Did> => {
    if (!input)
      return {
        // words-ok: JSON. Said to the AI, never shown to a person.
        text: 'The arguments weren’t complete JSON. Send them again, with fewer at once.',
        failed: true,
      };
    try {
      return { ...(await call(name, input)), failed: false };
    } catch (error) {
      if (error instanceof McpToolError)
        return { text: error.message, failed: true };
      throw error;
    }
  };
}

/** What the AI needs of a saved section: not its settings, which it sent. */
function brief(made: Record<string, unknown>) {
  const { section_id, position, still_needs, style_warnings } = made;
  return JSON.stringify({
    section_id,
    position,
    ...(Array.isArray(still_needs) && still_needs.length
      ? { still_needs }
      : {}),
    ...(style_warnings ? { style_warnings } : {}),
  });
}
