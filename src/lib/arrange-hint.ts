/**
 * What a section holds, in a few words and a small picture, so a creator
 * can tell one Arrange tile from another (#531): four social cards are
 * "Instagram", "YouTube"... and four pictures show themselves. Read from
 * the section's own settings; nothing is fetched.
 */
export interface SectionHint {
  /** A short line: the section's own title, handle, place or first words. */
  holds?: string;
  /** A picture address the section already shows. */
  picture?: string;
}

/** Settings that name a section, most telling first. */
const WORDS = [
  'title',
  'name',
  'heading',
  'place',
  'label',
  'question',
  'caption',
  'alt',
  'text',
  'message',
] as const;

/** Settings that hold the section's main picture. */
const PICTURES = ['image', 'src', 'photo', 'avatar', 'cover', 'logo'] as const;

/** Lists whose first item names or pictures the section. */
const LISTS = ['links', 'items', 'pictures', 'images', 'slides'] as const;

const MAX = 40;

/** One line of plain words: no Markdown marks, no line breaks. */
function plain(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value
    .split('\n')
    .map((part) => part.replace(/[*_#>`]|^\s*[-+]\s+/g, '').trim())
    .find(Boolean);
  if (!line) return undefined;
  return line.length > MAX ? `${line.slice(0, MAX - 1).trimEnd()}…` : line;
}

/** An address a picture can be drawn from in the editor. */
function address(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const src = value.trim();
  return /^(https:\/\/|\/(?!\/)|blob:)/.test(src) ? src : undefined;
}

function first<T>(
  props: Record<string, unknown>,
  keys: readonly string[],
  read: (value: unknown) => T | undefined
): T | undefined {
  for (const key of keys) {
    const found = read(props[key]);
    if (found !== undefined) return found;
  }
  return undefined;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const PLATFORM_NAMES: Record<string, string> = {
  x: 'X',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  github: 'GitHub',
  whatsapp: 'WhatsApp',
  soundcloud: 'SoundCloud',
};

function platformName(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const id = value.trim().toLowerCase();
  return PLATFORM_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

export function sectionHint(props: unknown): SectionHint {
  const own = record(props);
  if (!own) return {};
  const items = LISTS.map((key) => own[key])
    .filter(Array.isArray)
    .map((list) => record(list[0]))
    .filter((item) => item !== undefined);

  // A social card is told apart by its platform, then its handle.
  const platform = platformName(own.platform);
  const handle = plain(own.handle);
  const social = platform
    ? [platform, handle && `@${handle.replace(/^@/, '')}`]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  const holds =
    social ??
    first(own, WORDS, plain) ??
    (handle ? `@${handle.replace(/^@/, '')}` : undefined) ??
    items.map((item) => first(item, WORDS, plain)).find(Boolean);
  const picture =
    first(own, PICTURES, address) ??
    items.map((item) => first(item, PICTURES, address)).find(Boolean);
  return {
    ...(holds ? { holds } : {}),
    ...(picture ? { picture } : {}),
  };
}
