/*
 * The blocks a creator can put on a page in the editor (#20), and how their
 * settings are read. What each block takes comes from @levuche/ui: its
 * registry entry lists the block's settings, and those drive the editor's
 * settings panel, the checks on what's saved and what the page shows.
 *
 * Plain data and functions, so they run on the server, in the editor and in
 * tests.
 */
import {
  LOOK_SETTINGS,
  blockInfo,
  fitsSetting,
  isSafeHref,
  type BlockKind,
  type SettingField,
} from '@levuche/ui';
import {
  CONTACT_WORDS,
  contactKind,
  countWords,
  fitsContact,
  textLimit,
} from './field-limits.ts';
import { detailsKindOf } from './legal.ts';
import { isPictureAddress } from './pictures.ts';
import { CREATOR_SELLING_WORDS } from './selling-copy.ts';

/**
 * The blocks the "Add a section" panel offers, in its order: grouped as ui's
 * registry groups them (section-menu.ts names the groups). Each one draws
 * the same on a live page, which runs no script, as in the editor: no
 * player, form, copy button or anything that waits for a click to work
 * (section-menu.test.ts draws each one to check). Sections that need
 * selling (#28), packs (#32) or script on live pages come later.
 */
export const EDITOR_BLOCKS = [
  'creator-header',
  'social-icons',
  'social-card',
  'save-contact',
  'link-list',
  'link-card',
  'featured-link',
  'logo-tile',
  'link-chip',
  'app-badges',
  'booking-card',
  'membership-card',
  'site-image',
  'image-grid',
  'text-block',
  'section-heading',
  'quote-block',
  'spacer',
  'testimonials',
  'faq-list',
  'message-card',
  'map-card',
  'qr-code',
] as const;

/**
 * The blocks only a pasted link adds (#12): players, calendars, tickets and
 * booking pages. They aren't in the "Add a section" panel, because each one
 * starts from a link (see paste-link.ts) and plays only in the editor for
 * now (live pages show their cover), but once on a page they're edited,
 * saved and drawn like any other block. A pasted link can add some of the
 * panel's blocks too (a link card, a social card, a map, a QR code).
 */
export const LINK_BLOCKS = [
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
  'calendar-embed',
  'ticket-embed',
  'booking-embed',
] as const;

/** Every block the editor can put on a page, and save. */
export const OFFERED_BLOCKS = [...EDITOR_BLOCKS, ...LINK_BLOCKS] as const;
export type EditorBlockType = (typeof OFFERED_BLOCKS)[number];

export const isEditorBlock = (type: string): type is EditorBlockType =>
  (OFFERED_BLOCKS as readonly string[]).includes(type);

/**
 * The selling sections (#186, #193): saved and edited like any block once
 * on a page, but added only on a page whose selling is visible
 * (sellingVisible), and for now only by an AI agent's add_section, as
 * "Not on sale yet". The creator's Add a section lists them as coming
 * next until the sale card (#189) lets them pick a product.
 */
export const SELLING_BLOCKS = ['featured-pack'] as const;
export type SellingBlockType = (typeof SELLING_BLOCKS)[number];

export const isSellingBlock = (type: string): type is SellingBlockType =>
  (SELLING_BLOCKS as readonly string[]).includes(type);

/**
 * A selling section's settings that come with the product, not typed: its
 * price (rule 2: the price shown is the product's), an old price and its
 * saving line, and a checkout on another site (creator pages sell their
 * own products only, rule 3). The panel leaves them out, and an agent that
 * sends one is refused.
 */
export const PRODUCT_SETTINGS: readonly string[] = [
  'price',
  'was',
  'saveLabel',
  'href',
  'newTab',
  'sponsored',
  'nofollow',
];

/**
 * The settings the app owns in a block that can sell: the `sell` ref the
 * sale card writes when the creator picks a product, and the words shown
 * when it can't be bought. Never typed in a panel, never taken from an AI
 * agent, and kept as they are by every save (levuche-selling rule 12: a
 * save that drops `sell` takes a product off sale without a word).
 */
export const APP_OWNED_SETTINGS = ['sell', 'sellLabels'] as const;

/** Whether a block takes a product to sell (a `sell` setting in ui). */
const sellsProducts = (type: string) =>
  Boolean(blockInfo(type)?.settings.some((field) => field.type === 'product'));

/** The field types the panel can show. */
const EDITABLE_TYPES: ReadonlySet<SettingField['type']> = new Set([
  'text',
  'longText',
  'link',
  'picture',
  'toggle',
  'choice',
  'number',
  'colour',
  'dateTime',
  'list',
  'group',
]);

/**
 * The shared look fields the panel offers on every block. The rest of the
 * look (backgrounds, motion, own colours and fonts) comes later.
 */
const LOOK_NAMES = ['tone', 'size', 'radius', 'align', 'shadow', 'hideOn'];

/** Keeps the fields the panel can show, inside groups and lists too. */
function editable(fields: readonly SettingField[]): SettingField[] {
  return fields
    .filter((field) => EDITABLE_TYPES.has(field.type) && !field.forApp)
    .map((field) =>
      field.type === 'list' && field.fields
        ? { ...field, fields: editable(field.fields) }
        : field.type === 'group'
          ? { ...field, fields: editable(field.fields) }
          : field
    );
}

export interface BlockPanel {
  /** The block's name in the editor, from its summary. */
  label: string;
  kind: BlockKind;
  /** What the block shows, in panel order. */
  settings: SettingField[];
  /**
   * How the block looks. Unset, each block keeps its own default, so these
   * fields have none here.
   */
  look: SettingField[];
}

const LABELS: Record<EditorBlockType, string> = {
  'creator-header': 'Profile',
  'social-icons': 'Social icons',
  'link-list': 'Links',
  'text-block': 'Text',
  'site-image': 'Picture',
  'youtube-video': 'Video',
  'spotify-embed': 'Spotify',
  'soundcloud-embed': 'SoundCloud',
  'apple-music-embed': 'Apple Music',
  'deezer-embed': 'Deezer',
  'tiktok-video': 'TikTok video',
  'instagram-post': 'Instagram post',
  'link-embed': 'Player',
  'calendar-embed': 'Calendar',
  'ticket-embed': 'Tickets',
  'social-card': 'Social card',
  'booking-embed': 'Booking page',
  'map-card': 'Map',
  'qr-code': 'QR code',
  'link-card': 'Link card',
  'save-contact': 'Save contact',
  'featured-link': 'Featured link',
  'logo-tile': 'Logo tile',
  'link-chip': 'Link chip',
  'app-badges': 'App badges',
  'booking-card': 'Booking',
  'membership-card': 'Membership',
  'image-grid': 'Picture grid',
  'section-heading': 'Heading',
  'quote-block': 'Quote',
  spacer: 'Space',
  testimonials: 'Testimonials',
  'faq-list': 'Questions and answers',
  'message-card': 'Message button',
};

/**
 * A block's settings panel, or undefined for a block the app doesn't
 * save. A selling section's panel leaves out what comes with its product.
 */
export function blockPanel(type: string): BlockPanel | undefined {
  const selling = isSellingBlock(type);
  const info = isEditorBlock(type) || selling ? blockInfo(type) : undefined;
  if (!info) return undefined;
  return {
    label: selling
      ? CREATOR_SELLING_WORDS.section.name
      : LABELS[type as EditorBlockType],
    kind: info.kind,
    settings: editable(info.settings).filter(
      (field) => !selling || !PRODUCT_SETTINGS.includes(field.name)
    ),
    look: LOOK_SETTINGS.filter((field) => LOOK_NAMES.includes(field.name)).map(
      (field) => ({ ...field, default: undefined }) as SettingField
    ),
  };
}

/**
 * Whether a block sells or collects visitors' details, from its registry
 * entry, for the reminder to add a Privacy policy (#10). Any block ui knows,
 * offered in the editor or not.
 */
export const detailsKind = (type: string) => detailsKindOf(blockInfo(type));

/** What a new block of `type` starts with: empty lists, nothing made up. */
export function newBlockProps(
  type: EditorBlockType | SellingBlockType
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const field of blockPanel(type)?.settings ?? []) {
    if (field.type === 'list' && field.required) props[field.name] = [];
  }
  return props;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The longest a block's saved settings can be, as JSON. */
export const MAX_PROPS_LENGTH = 20_000;

/**
 * What's saved for a block: only the fields its panel has, and the ones
 * the app owns in a block that sells (APP_OWNED_SETTINGS), as plain JSON.
 * Null when it isn't an object, a setting holds more than it takes
 * (lengthProblems, #261) or the whole is too long (saveProblem says
 * which). Values are checked again, one by one, when the page is drawn
 * (readyProps), so a half-typed link is kept in the draft without ever
 * reaching the page.
 */
export function savedProps(
  type: string,
  props: unknown
): Record<string, unknown> | null {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return null;
  const names = new Set([
    ...[...panel.settings, ...panel.look].map((f) => f.name),
    ...(sellsProducts(type) ? APP_OWNED_SETTINGS : []),
  ]);
  const kept = Object.fromEntries(
    Object.entries(props).filter(
      ([name, value]) => names.has(name) && value !== undefined
    )
  );
  if (lengthProblems(type, kept).length) return null;
  const json = JSON.stringify(kept);
  if (json.length > MAX_PROPS_LENGTH) return null;
  return JSON.parse(json);
}

/** Why savedProps refused a block's settings, for the editor to say. */
export const saveProblem = (type: string, props: unknown) =>
  lengthProblems(type, props)[0] ?? 'This section holds too much to save.';

/** A string typed into a block, with its field and where it sits. */
type Typed = { field: SettingField; value: string; where: string };

/**
 * Every string typed into `value`, at any depth: `where` says where a
 * nested one sits, as " in contact card" or " in question 2".
 */
function typedValues(
  fields: readonly SettingField[],
  value: Record<string, unknown>,
  where = ''
): Typed[] {
  return fields.flatMap((field): Typed[] => {
    const own = value[field.name];
    if (typeof own === 'string') return [{ field, value: own, where }];
    if (field.type === 'group' && isRecord(own))
      return typedValues(
        field.fields,
        own,
        ` in ${field.label.toLowerCase()}${where}`
      );
    if (field.type !== 'list' || !Array.isArray(own)) return [];
    const item = field.itemLabel ?? 'Item';
    return own.flatMap((entry, i): Typed[] => {
      if (field.fields)
        return isRecord(entry)
          ? typedValues(
              field.fields,
              entry,
              ` in ${item.toLowerCase()} ${i + 1}${where}`
            )
          : [];
      return typeof entry === 'string'
        ? [
            {
              field: {
                name: field.name,
                label: `${item} ${i + 1}`,
                type: field.of ?? 'text',
              } as SettingField,
              value: entry,
              where: ` in ${field.label.toLowerCase()}${where}`,
            },
          ]
        : [];
    });
  });
}

/**
 * Words longer than their setting takes (TEXT_LIMITS, #261), as "Name is
 * 3,000 characters long. Keep it to 300.", one line per setting. The
 * editor's boxes stop there, so only another way in (an AI agent, a
 * script calling the save action) gets here.
 */
export function lengthProblems(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return typedValues([...panel.settings, ...panel.look], props).flatMap(
    ({ field, value, where }) => {
      const limit = textLimit(field);
      return limit !== undefined && value.length > limit
        ? [
            `${field.label}${where} is ${countWords(value.length)} characters long. Keep it to ${countWords(limit)}.`,
          ]
        : [];
    }
  );
}

/**
 * Email addresses and phone numbers that ui's checkers refuse, as
 * "“not an email” for email in contact card isn’t an email address…".
 * The card would leave them out without a word.
 */
function contactProblems(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): string[] {
  return typedValues(fields, value).flatMap(
    ({ field, value: typed, where }) => {
      const kind = contactKind(field);
      const shown = typed.trim();
      return kind && shown && !fitsContact(kind, shown)
        ? [
            `“${shown.slice(0, 60)}” for ${field.label.toLowerCase()}${where} ${CONTACT_WORDS[kind]}`,
          ]
        : [];
    }
  );
}

/** Addresses on the page: a link must be safe, a picture on https. */
function fitsValue(field: SettingField, value: unknown): boolean {
  if (field.type === 'picture') return isPictureAddress(value);
  if (field.type === 'link') return isSafeHref(value as string);
  if (field.type === 'text' || field.type === 'longText')
    return typeof value === 'string' && value.trim() !== '';
  return fitsSetting(field, value);
}

/** The fields of `value` that fit, and the labels of required ones missing. */
function readFields(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): { props: Record<string, unknown>; missing: string[] } {
  const props: Record<string, unknown> = {};
  const missing: string[] = [];
  for (const field of fields) {
    const read = readField(field, value[field.name]);
    if (read === undefined) {
      if (field.required) missing.push(field.label);
    } else {
      props[field.name] = read;
    }
  }
  return { props, missing };
}

/** A field's value as the block takes it, or undefined when it's not set. */
function readField(field: SettingField, value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (field.type === 'list') {
    if (!Array.isArray(value)) return undefined;
    // Items still being filled in are left out, the rest still show.
    const items = field.fields
      ? value.flatMap((item) => {
          if (!isRecord(item)) return [];
          const read = readFields(field.fields ?? [], item);
          return read.missing.length ? [] : [read.props];
        })
      : value.filter((item) =>
          fitsValue({ name: '', label: '', type: field.of ?? 'text' }, item)
        );
    const limited = field.max === undefined ? items : items.slice(0, field.max);
    if (field.required && limited.length === 0) return undefined;
    if (field.min !== undefined && limited.length < field.min) return undefined;
    return limited;
  }
  if (field.type === 'group') {
    if (!isRecord(value)) return undefined;
    const read = readFields(field.fields, value);
    return read.missing.length ? undefined : read.props;
  }
  return fitsValue(field, value)
    ? typeof value === 'string'
      ? value.trim()
      : value
    : undefined;
}

export interface ReadyBlock {
  /** What the block takes, with anything unfinished left out. */
  props: Record<string, unknown>;
  /** Required fields still to fill in, by label: the block shows once none are. */
  missing: string[];
}

/**
 * A saved block's settings as the page shows them. A block with `missing`
 * fields is left off the live page, and the editor asks for them instead.
 */
export function readyProps(type: string, props: unknown): ReadyBlock {
  const panel = blockPanel(type);
  if (!panel) return { props: {}, missing: ['A section Levuche knows'] };
  const value = isRecord(props) ? props : {};
  const shown = readFields(panel.settings, value);
  const look = readFields(panel.look, value);
  return { props: { ...look.props, ...shown.props }, missing: shown.missing };
}

/** Every link and picture typed into `value`, with its field, at any depth. */
function addresses(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): { field: SettingField; value: string }[] {
  return fields.flatMap((field) => {
    const own = value[field.name];
    if ((field.type === 'link' || field.type === 'picture') && own)
      return typeof own === 'string' && own.trim()
        ? [{ field, value: own }]
        : [];
    if (field.type === 'group' && isRecord(own))
      return addresses(field.fields, own);
    if (field.type === 'list' && Array.isArray(own))
      return own.flatMap((item) =>
        field.fields && isRecord(item)
          ? addresses(field.fields, item)
          : field.of === 'link' && typeof item === 'string' && item.trim()
            ? [
                {
                  field: { ...field, type: 'link' } as SettingField,
                  value: item,
                },
              ]
            : []
      );
    return [];
  });
}

/**
 * What stops a block from going live as the creator means it: needed
 * fields left empty, and links or pictures that won't open (the page would
 * quietly leave them out). Empty when the block is ready.
 */
export function blockProblems(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel) return ['Levuche doesn’t know this section. Remove it.'];
  const value = isRecord(props) ? props : {};
  const problems: string[] = [];
  const started = new Set<string>();
  for (const field of panel.settings) {
    const items = value[field.name];
    if (field.type !== 'list' || !field.fields || !Array.isArray(items))
      continue;
    const unfinished = items.filter(
      (item) =>
        isRecord(item) &&
        Object.values(item).some((v) => v !== '' && v !== undefined) &&
        readFields(field.fields ?? [], item).missing.length > 0
    ).length;
    if (unfinished) {
      started.add(field.label);
      const item = (field.itemLabel ?? 'item').toLowerCase();
      // "in links" says nothing when the section is Links already.
      const where =
        field.label.toLowerCase() === panel.label.toLowerCase()
          ? ''
          : ` in ${field.label.toLowerCase()}`;
      problems.push(
        unfinished === 1
          ? `Finish or remove the unfinished ${item}${where}.`
          : `Finish or remove ${unfinished} unfinished ${item}s${where}.`
      );
    }
  }
  // A list with an unfinished item already says what to do.
  for (const label of readyProps(type, props).missing)
    if (!started.has(label))
      problems.unshift(`Fill in ${label.toLowerCase()}.`);
  for (const { field, value: address } of addresses(panel.settings, value)) {
    if (!fitsValue(field, address))
      problems.push(
        field.type === 'picture'
          ? `A picture address has to start with https://.`
          : `“${address.slice(0, 60)}” isn’t a full link. Start it with https://.`
      );
  }
  problems.push(
    ...contactProblems(panel.settings, value),
    ...lengthProblems(type, value)
  );
  return problems;
}

/** Every picture address typed into a block's settings, at any depth. */
export function pictureAddresses(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return addresses(panel.settings, props)
    .filter(({ field }) => field.type === 'picture')
    .map(({ value }) => value.trim());
}

/**
 * What's wrong with settings a program (an AI agent, docs/AGENTS.md) sends,
 * checked strictly, where the editor would keep a half-typed value in the
 * draft: a setting the block doesn't have, a value that doesn't fit its
 * field (a link that won't open, a word outside a choice), or a list item
 * that would be left off the page. Empty when everything fits. Required
 * fields still empty aren't problems here: readyProps lists them.
 */
export function settingsProblems(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel) return ['Levuche doesn’t offer this section.'];
  if (!isRecord(props)) return ['Send the settings as an object.'];
  const fields = new Map(
    [...panel.settings, ...panel.look].map((f) => [f.name, f])
  );
  const problems: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    const field = fields.get(name);
    // Selling is the creator's to commit (#193): a product, its price or
    // anything else that puts a section on sale never comes from an agent.
    if (
      (APP_OWNED_SETTINGS as readonly string[]).includes(name) ||
      (isSellingBlock(type) && PRODUCT_SETTINGS.includes(name))
    ) {
      problems.push(CREATOR_SELLING_WORDS.agent.creatorsSetting(name));
      continue;
    }
    if (!field) {
      problems.push(`“${name}” isn’t a setting of this section.`);
      continue;
    }
    if (value === null || value === undefined) continue;
    if (field.type === 'list') {
      if (!Array.isArray(value)) {
        problems.push(`“${name}” (${field.label}) doesn’t fit: ${hint(field)}`);
        continue;
      }
      // Every item counts here, before the page's own limits trim the list.
      const fits = readField(
        { ...field, required: false, min: undefined, max: undefined },
        value
      );
      const kept = Array.isArray(fits) ? fits.length : 0;
      if (kept < value.length)
        problems.push(
          `${value.length - kept} of the items in “${name}” (${field.label}) don’t fit or miss a required part, so they wouldn’t show.`
        );
      if (field.max !== undefined && value.length > field.max)
        problems.push(
          `“${name}” (${field.label}) takes at most ${field.max} items.`
        );
      continue;
    }
    if (readField(field, value) === undefined)
      problems.push(`“${name}” (${field.label}) doesn’t fit: ${hint(field)}`);
  }
  // Too long, or not an email or phone, at any depth (#261).
  const sent = Object.fromEntries(
    Object.entries(props).filter(([name]) => fields.has(name))
  );
  problems.push(
    ...contactProblems([...fields.values()], sent),
    ...lengthProblems(type, sent)
  );
  return problems;
}

/** What a field takes, in a few words, for a problem line. */
function hint(field: SettingField): string {
  switch (field.type) {
    case 'link':
      return 'use a full https:// address, mailto:, tel: or a path such as /about.';
    case 'picture':
      return 'use the address of a picture.';
    case 'choice':
      return `use one of ${field.options.map((o) => JSON.stringify(o)).join(', ')}.`;
    case 'number':
      return 'use a number in range.';
    case 'toggle':
      return 'use true or false.';
    case 'list':
      return 'use a list of items.';
    case 'group':
      return 'use an object with its parts.';
    default:
      return 'use text that isn’t empty.';
  }
}

/** Every link address typed into a block's settings, at any depth. */
export function linkAddresses(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return addresses(panel.settings, props)
    .filter(({ field }) => field.type === 'link')
    .map(({ value }) => value.trim());
}
