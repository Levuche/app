// levuche.com's showcase stories (the website's /showcases pages, read from
// the Buildbase collection `showcases`; website docs/BUILDBASE.md has the
// fields). Showcase publishers write them through the agent tools in
// ./agent/showcase-story-tools.ts; the website only reads them. Not the
// claimable showcase pages in ./showcase.ts: those are creator pages.
//
// Writes use an org API token kept for this alone (SHOWCASES_BUILDBASE_TOKEN,
// docs/DEPLOY.md): its role may read, create, update and delete collection
// records and create assets, nothing else. No Next.js here, so it's tested on
// its own.
import {
  MAX_PICTURE_BYTES,
  MAX_SIDE,
  type PictureInfo,
  readPicture,
} from './pictures.ts';

export const COLLECTION_SLUG = 'showcases';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RELATIONSHIPS = ['our-product', 'demo-public-info'] as const;
export const DEVICES = ['computer', 'tablet', 'phone'] as const;
export const STATUSES = ['draft', 'published'] as const;

/** The collection's text limits (its fields' `max`). */
export const LIMITS = {
  title: 120,
  slug: 80,
  summary: 320,
  brand_name: 120,
  list: 500,
  screenshots: 100_000,
  body: 1_000_000,
  image_sizes: 200_000,
} as const;

/** The most pictures one story may have. */
export const MAX_SCREENSHOTS = 40;

export interface Screenshot {
  src: string;
  alt: string;
  caption?: string;
  device?: (typeof DEVICES)[number];
}

/** What a publisher sends: every field the collection has, by its slug. */
export interface StoryInput {
  slug: string;
  title?: string;
  summary?: string;
  brand_name?: string;
  brand_url?: string;
  relationship?: string;
  cover_image?: string;
  screenshots?: Screenshot[];
  tools_used?: string[];
  tags?: string[];
  body?: string;
  status?: string;
  published_at?: string;
  order?: number | null;
}

/** The fields a new story can't be saved without. */
export const REQUIRED = [
  'title',
  'summary',
  'brand_name',
  'brand_url',
  'relationship',
  'cover_image',
  'screenshots',
  'body',
] as const;

/**
 * A picture the website will show: a public file in Buildbase's storage.
 * The website drops any other address (website src/lib/showcase-data.ts).
 */
export function storagePicture(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  try {
    const url = new URL(src);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'storage.googleapis.com' &&
      url.pathname.startsWith('/buildbase/') &&
      !url.pathname.includes('..')
    );
  } catch {
    return false;
  }
}

/**
 * A Levuche link that stops working or isn't for the public: a share,
 * showcase or preview link to a creator page, or a claim link. Stories
 * never link to one (the website shows it as text).
 */
export function expiringLevucheLink(href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const onPages =
    host === 'levuche.page' ||
    host.endsWith('.levuche.page') ||
    host === 'sites-dev.levuche.com' ||
    host.endsWith('.sites-dev.levuche.com');
  if (onPages)
    return (
      /\/(share|showcase|s|preview)(\/|$)/i.test(url.pathname) ||
      [...url.searchParams.keys()].some((k) =>
        /^(share|preview|showcase|token|key)$/i.test(k)
      )
    );
  if (/^app(-dev)?\.levuche\.com$/.test(host))
    return /^\/(claim|share|showcase|s)(\/|$)/i.test(url.pathname);
  return false;
}

const URLS = /https?:\/\/[^\s"'<>)\]}]+/g;

/** Problems in an MDX body that the website would drop or show broken. */
export function bodyProblems(body: string): string[] {
  const problems: string[] = [];
  const expiring = [
    ...new Set((body.match(URLS) ?? []).filter(expiringLevucheLink)),
  ];
  if (expiring.length)
    problems.push(
      `body links to Levuche share, showcase, preview or claim links, which stop working: ${expiring.slice(0, 3).join(', ')}. Leave them out.`
    );
  const local = body.match(
    /(?:src=|\]\()\s*["']?(\.{1,2}\/|images\/)[^\s"')]*/
  );
  if (local)
    problems.push(
      `body has a picture at a file path (${local[0]}). Upload it with upload_showcase_picture and use the address it gives.`
    );
  for (const tag of body.matchAll(/<(?:Screenshot|img)\b[^>]*>/g)) {
    const src = /\bsrc=["']([^"']+)["']/.exec(tag[0])?.[1];
    if (src && !src.startsWith('/') && !storagePicture(src)) {
      problems.push(
        `body has a picture from another site (${src}). Upload it with upload_showcase_picture and use the address it gives.`
      );
      break;
    }
  }
  if (/<script\b/i.test(body))
    problems.push('body has a <script>, which the website drops. Take it out.');
  return problems;
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** A comma-separated field from a list, without commas inside a word. */
function joinList(name: string, value: unknown, problems: string[]) {
  if (!Array.isArray(value)) {
    problems.push(`${name} is a list of words.`);
    return '';
  }
  const words = value.map(text).filter(Boolean);
  if (words.some((word) => word.includes(',')))
    problems.push(`${name}: one word or phrase per item, without commas.`);
  const joined = words.join(', ');
  if (joined.length > LIMITS.list)
    problems.push(`${name} is longer than ${LIMITS.list} characters.`);
  return joined;
}

/**
 * The collection record for what a publisher sent, or every problem with
 * it at once. `creating` asks for every required field; an update sends
 * only what was given and keeps the rest.
 */
export function storyRecord(
  input: StoryInput,
  creating: boolean
):
  | { ok: true; data: Record<string, unknown>; pictures: string[] }
  | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const data: Record<string, unknown> = {};
  const pictures: string[] = [];
  const given = (key: keyof StoryInput) => input[key] !== undefined;

  const slug = text(input.slug);
  if (!SLUG_PATTERN.test(slug) || slug.length > LIMITS.slug)
    problems.push(
      `slug is lowercase letters, numbers and single hyphens, up to ${LIMITS.slug} characters, such as my-brand.`
    );
  data.slug = slug;

  if (creating)
    for (const key of REQUIRED)
      if (!given(key)) problems.push(`${key} is needed for a new story.`);

  for (const key of ['title', 'summary', 'brand_name'] as const) {
    if (!given(key)) continue;
    const value = text(input[key]);
    if (!value) problems.push(`${key} can’t be empty.`);
    else if (value.length > LIMITS[key])
      problems.push(`${key} is longer than ${LIMITS[key]} characters.`);
    data[key] = value;
  }

  if (given('brand_url')) {
    const value = text(input.brand_url);
    let ok = false;
    try {
      ok = ['https:', 'http:'].includes(new URL(value).protocol);
    } catch {
      ok = false;
    }
    if (!ok) problems.push('brand_url is the brand’s web address, https://…');
    else if (expiringLevucheLink(value))
      problems.push('brand_url can’t be a share, preview or claim link.');
    data.brand_url = value;
  }

  if (given('relationship')) {
    const value = text(input.relationship);
    if (!(RELATIONSHIPS as readonly string[]).includes(value))
      problems.push(`relationship is ${RELATIONSHIPS.join(' or ')}.`);
    data.relationship = value;
  }

  if (given('cover_image')) {
    const value = text(input.cover_image);
    if (!storagePicture(value))
      problems.push(
        'cover_image is an address from upload_showcase_picture (storage.googleapis.com/buildbase/…).'
      );
    else pictures.push(value);
    data.cover_image = value;
  }

  if (given('screenshots')) {
    const list = input.screenshots;
    if (!Array.isArray(list) || !list.length)
      problems.push('screenshots is a list of at least one picture.');
    else if (list.length > MAX_SCREENSHOTS)
      problems.push(`screenshots has more than ${MAX_SCREENSHOTS} pictures.`);
    else {
      const shots = list.map((shot, i) => {
        const src = text(shot?.src);
        const alt = text(shot?.alt);
        const caption = text(shot?.caption);
        const device = text(shot?.device) || 'computer';
        if (!storagePicture(src))
          problems.push(
            `screenshots[${i}].src is an address from upload_showcase_picture.`
          );
        else pictures.push(src);
        if (!alt)
          problems.push(
            `screenshots[${i}].alt says what the picture shows, for people who can’t see it.`
          );
        if (!(DEVICES as readonly string[]).includes(device))
          problems.push(`screenshots[${i}].device is ${DEVICES.join(', ')}.`);
        return caption ? { src, alt, caption, device } : { src, alt, device };
      });
      const json = JSON.stringify(shots);
      if (json.length > LIMITS.screenshots)
        problems.push('screenshots is too long. Shorten the captions.');
      data.screenshots = json;
    }
  }

  if (given('tools_used'))
    data.tools_used = joinList('tools_used', input.tools_used, problems);
  if (given('tags')) data.tags = joinList('tags', input.tags, problems);

  if (given('body')) {
    const body = typeof input.body === 'string' ? input.body : '';
    if (!body.trim()) problems.push('body can’t be empty.');
    else if (body.length > LIMITS.body)
      problems.push(`body is longer than ${LIMITS.body} characters.`);
    else problems.push(...bodyProblems(body));
    data.body = body;
    for (const tag of body.matchAll(
      /\bsrc=["'](https:\/\/storage\.googleapis\.com\/buildbase\/[^"']+)["']/g
    ))
      pictures.push(tag[1]);
  }

  if (given('status')) {
    const value = text(input.status);
    if (!(STATUSES as readonly string[]).includes(value))
      problems.push('status is draft or published.');
    data.status = value;
  } else if (creating) data.status = 'draft';

  if (given('published_at')) {
    const value = text(input.published_at);
    if (value && Number.isNaN(Date.parse(value)))
      problems.push('published_at is a date, such as 2026-12-09.');
    data.published_at = value;
  }

  if (given('order')) {
    const value = input.order;
    if (value === null) data.order = '';
    else if (typeof value !== 'number' || !Number.isInteger(value))
      problems.push('order is a whole number, or null for none.');
    else data.order = value;
  }

  return problems.length
    ? { ok: false, problems }
    : { ok: true, data, pictures: [...new Set(pictures)] };
}

/** A stored story as the tools show it. */
export interface StoredStory {
  record_id: string;
  created_at: string;
  data: Record<string, unknown>;
}

export interface ImageSize {
  width: number;
  height: number;
  webp?: Record<string, string>;
}

/** `image_sizes` as stored: a JSON map from picture address to its size. */
export function readImageSizes(value: unknown): Record<string, ImageSize> {
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const map = JSON.parse(value);
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch {
    return {};
  }
}

/** The answer when Buildbase refuses or can't be reached. */
export class StoriesError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface StoriesConfig {
  serverUrl: string;
  token: string;
  fetch?: typeof fetch;
}

/**
 * The `showcases` collection through the organization API: read, write
 * and delete records of its live version, and upload pictures as public
 * assets.
 */
export function showcaseStories(config: StoriesConfig) {
  const server = config.serverUrl.replace(/\/+$/, '');
  const go = config.fetch ?? fetch;

  async function api(method: string, path: string, body?: unknown) {
    const res = await go(`${server}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const raw = await res.text();
    let data: Record<string, unknown> | null = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!res.ok || data?.success === false || data?.error === true) {
      const why =
        (data?.message as string | undefined) ||
        (data?.reason as string | undefined) ||
        raw.slice(0, 200) ||
        `status ${res.status}`;
      throw new StoriesError(why, res.status);
    }
    return (data?.data ?? data) as Record<string, unknown>;
  }

  let where: Promise<{ collectionId: string; versionId: string }> | null = null;

  /** The collection's id and its live version's id, read once. */
  function live() {
    where ??= (async () => {
      const filter = encodeURIComponent(
        JSON.stringify({ slug: COLLECTION_SLUG })
      );
      const found = await api('GET', `/api/collections?filter=${filter}`);
      const collection = (found?.docs as { _id: string }[] | undefined)?.[0];
      if (!collection)
        throw new StoriesError(
          `There is no ${COLLECTION_SLUG} collection in this environment.`,
          404
        );
      const versions = await api(
        'GET',
        `/api/collections/${collection._id}/versions`
      );
      const version = (
        versions?.docs as { _id: string; live?: boolean }[] | undefined
      )?.find((one) => one.live);
      if (!version)
        throw new StoriesError(
          `The ${COLLECTION_SLUG} collection has no live version.`,
          404
        );
      return { collectionId: collection._id, versionId: version._id };
    })().catch((error) => {
      where = null;
      throw error;
    });
    return where;
  }

  const recordsPath = async () => {
    const { collectionId, versionId } = await live();
    return `/api/collections/${collectionId}/versions/${versionId}/records`;
  };

  const asStory = (row: Record<string, unknown>): StoredStory => ({
    record_id: String(row._id ?? row.id ?? ''),
    created_at: String(row.createdAt ?? ''),
    data: (row.data as Record<string, unknown>) ?? {},
  });

  /** Every story, newest record first. */
  async function list(): Promise<StoredStory[]> {
    const path = await recordsPath();
    const rows: StoredStory[] = [];
    for (let page = 1; page <= 20; page++) {
      const result = await api('GET', `${path}?$limit=100&$page=${page}`);
      rows.push(
        ...((result?.docs as Record<string, unknown>[]) ?? []).map(asStory)
      );
      if (!result?.hasNextPage) break;
    }
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  /** The story the website shows at a slug: the newest record with it. */
  async function find(slug: string) {
    return (await list()).find((story) => story.data.slug === slug) ?? null;
  }

  async function create(data: Record<string, unknown>) {
    return asStory(await api('POST', await recordsPath(), data));
  }

  async function update(recordId: string, data: Record<string, unknown>) {
    return asStory(
      await api('PATCH', `${await recordsPath()}/${recordId}`, data)
    );
  }

  async function remove(recordId: string) {
    await api('DELETE', `${await recordsPath()}/${recordId}`);
  }

  /** Keeps a picture as a public asset and answers its address. */
  async function upload(name: string, picture: Uint8Array, type: string) {
    const bytes = new Uint8Array(picture);
    const intent = await api('POST', '/api/assets/uploads', {
      name,
      size: bytes.length,
      contentType: type,
      public: true,
      purpose: 'showcases',
    });
    let asset: Record<string, unknown> | undefined;
    if (intent?.mode === 'direct') {
      const put = await go(String(intent.url), {
        method: String(intent.method || 'PUT'),
        headers: intent.headers as Record<string, string>,
        body: bytes,
      });
      if (!put.ok)
        throw new StoriesError(`The upload was refused (${put.status}).`, 502);
      asset = await api(
        'POST',
        `/api/assets/uploads/${intent.uploadId}/complete`
      );
    } else {
      const form = new FormData();
      form.append('file', new Blob([bytes], { type }), name);
      form.append('public', 'true');
      const res = await go(`${server}/api/assets`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}` },
        body: form,
      });
      const data = (await res.json().catch(() => null)) as {
        data?: { file?: Record<string, unknown>[] };
        file?: Record<string, unknown>[];
      } | null;
      if (!res.ok)
        throw new StoriesError(`The upload was refused (${res.status}).`, 502);
      asset = (data?.data ?? data)?.file?.[0];
    }
    const url = (asset?.bucket as { url?: string } | undefined)?.url;
    if (!storagePicture(url))
      throw new StoriesError('The upload gave no public address.', 502);
    return url;
  }

  /**
   * Width and height of the pictures a story uses that `sizes` doesn't
   * have yet, read from the files themselves. A picture that can't be read
   * is left out: the website then shows it without a set size.
   */
  async function measure(
    pictures: string[],
    sizes: Record<string, ImageSize>
  ): Promise<Record<string, ImageSize>> {
    const next = { ...sizes };
    for (const src of pictures) {
      if (next[src]?.width || !storagePicture(src)) continue;
      try {
        const res = await go(src);
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const info = readPicture(bytes);
        if (info) next[src] = { width: info.width, height: info.height };
      } catch {
        // Left without a size.
      }
    }
    return next;
  }

  return { list, find, create, update, remove, upload, measure };
}

export type ShowcaseStories = ReturnType<typeof showcaseStories>;

/** Checks a picture before it's uploaded, or says what's wrong. */
export function checkPicture(
  bytes: Uint8Array
): { ok: true; info: PictureInfo } | { ok: false; error: string } {
  if (bytes.length > MAX_PICTURE_BYTES)
    return { ok: false, error: 'The picture is bigger than 5 MB.' };
  const info = readPicture(bytes);
  if (!info)
    return { ok: false, error: 'That isn’t a JPEG, PNG or WebP picture.' };
  if (info.width > MAX_SIDE || info.height > MAX_SIDE)
    return {
      ok: false,
      error: `The picture is wider or taller than ${MAX_SIDE} pixels.`,
    };
  return { ok: true, info };
}
