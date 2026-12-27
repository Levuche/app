// The page check on Home (#1650): what helps people find a page, trust it
// and use it, ticked by itself from the page's latest changes, each open
// line with the place to fix it. It puts together checks that already
// existed one by one: the accessibility list (#734), the Privacy policy
// reminder (#10) and what only AI agents were told (design-check.ts).
//
// It never stops a publish (publish.ts does that), and only the page's own
// team sees it: a badge for visitors would read as Levuche vouching for the
// creator (docs/SITES.md).
import { draftAccessibility, settingHref } from './accessibility.ts';
import type { PageSnapshot, SiteSnapshot } from './db.ts';
import { hasOwnProfiles } from './design-check.ts';
import type { WrittenPolicy } from './legal.ts';
import { draftPrivacyReminder } from './publish.ts';
import { facePage, profile, shareText } from './sharing.ts';

export type PageCheckId =
  | 'search'
  | 'intro'
  | 'description'
  | 'profiles'
  | 'contact'
  | 'pictures'
  | 'readable'
  | 'privacy'
  | 'questions'
  | 'more';

export interface PageCheckItem {
  id: PageCheckId;
  /** What it is, as the line says it, done or not. */
  label: string;
  done: boolean;
  /** While it's open: what's missing, and why it helps. */
  what: string;
  /** The words on its button. */
  action: string;
  /** Where it's fixed. */
  href: string;
}

/** Questions a page answers before its line is ticked. */
export const ENOUGH_QUESTIONS = 3;
/** Letters on a page beside Home before it counts as one to read. */
export const ENOUGH_LETTERS = 300;

const filled = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '';

/** Every piece of text in a section's settings, however deep. */
function* textsIn(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value.trim();
  else if (Array.isArray(value)) for (const one of value) yield* textsIn(one);
  else if (value && typeof value === 'object')
    for (const one of Object.values(value)) yield* textsIn(one);
}

/** Addresses that open a message or a call to the creator. */
const MESSAGE_LINK =
  /^((mailto|tel|sms):.|https?:\/\/(wa\.me|api\.whatsapp\.com|m\.me|t\.me)\/.)/i;

/** Whether a section lets a visitor write, call or book. */
function reaches({ type, props }: { type: string; props: unknown }): boolean {
  const own = (props ?? {}) as Record<string, unknown>;
  if (type === 'contact-form') return true;
  if (type === 'message-card') return filled(own.to);
  if (type === 'save-contact') {
    const card = (own.contact ?? {}) as Record<string, unknown>;
    return filled(card.email) || filled(card.phone);
  }
  if (type === 'booking-embed') return filled(own.src);
  return [...textsIn(own)].some((one) => MESSAGE_LINK.test(one));
}

/** Questions with their answers, over all the pages. */
const answered = (pages: readonly PageSnapshot[]) =>
  pages
    .flatMap((page) => page.blocks)
    .filter((block) => block.type === 'faq-list')
    .flatMap(({ props }) => (Array.isArray(props.items) ? props.items : []))
    .filter((one) => filled(one?.question) && filled(one?.answer)).length;

/** Settings that hold words to read, in every section that has them. */
const TO_READ = /^(text|title|detail|question|answer|quote)$/;

/** How many letters a visitor can read in a section's settings. */
function letters(value: unknown, key = ''): number {
  if (typeof value === 'string')
    return TO_READ.test(key) ? value.replace(/[^\p{L}\p{M}]/gu, '').length : 0;
  if (Array.isArray(value))
    return value.reduce<number>((sum, one) => sum + letters(one), 0);
  if (value && typeof value === 'object')
    return Object.entries(value).reduce(
      (sum, [name, one]) => sum + letters(one, name),
      0
    );
  return 0;
}

const lettersOn = (page: PageSnapshot) =>
  page.blocks.reduce((sum, block) => sum + letters(block.props), 0);

/** "“Shop”", or "“Shop” and 2 others". */
const named = (pages: readonly PageSnapshot[]) =>
  pages.length === 1
    ? `“${pages[0].title}”`
    : `“${pages[0].title}” and ${pages.length - 1} ${pages.length === 2 ? 'other' : 'others'}`;

/** The check of a whole draft, in the order Home lists it. */
export function pageCheck({
  workspaceId,
  handle,
  draft,
  written,
  hideFromSearch,
  morePages,
}: {
  workspaceId: string;
  handle: string;
  draft: SiteSnapshot;
  /** The policies written in Levuche. */
  written: readonly WrittenPolicy[];
  hideFromSearch: boolean;
  /** Whether the creator has bought several pages. */
  morePages: boolean;
}): PageCheckItem[] {
  const at = `/sites/${workspaceId}`;
  const section = (id: string | undefined) =>
    id ? `${at}/edit?block=${encodeURIComponent(id)}` : `${at}/edit`;
  // A page shown by its link only isn't one for people to find.
  const pages = draft.pages.filter((page) => !page.hidden);
  const blocks = pages.flatMap((page) => page.blocks);
  const first = (type: string) => blocks.find((one) => one.type === type)?.id;

  const face = facePage(pages);
  const { name, tagline } = face
    ? profile(face)
    : { name: null, tagline: null };
  const header = face?.blocks.find((one) => one.type === 'creator-header');

  const undescribed = pages.filter(
    (page) => !shareText(page, handle).description
  );
  const notes = draftAccessibility(draft);
  const pictures = notes.filter((note) => note.kind === 'picture');
  const hardToRead = notes.filter((note) => note.kind !== 'picture');
  // The same reminder with no policies says whether the page needs one.
  const needsPrivacy = draftPrivacyReminder({ ...draft, legal: undefined });
  const others = pages.filter((page) => page.path !== '');
  const questions = answered(pages);

  return [
    {
      id: 'search',
      label: 'Google and others may list your page',
      done: !hideFromSearch,
      what: 'Your page asks search engines to leave it out. Fine if you meant it; if not, let them in.',
      action: 'Change it',
      href: `${at}/settings?open=search#search`,
    },
    {
      id: 'intro',
      label: 'Your name, and a line that says what you do',
      done: Boolean(name && tagline),
      what: 'Such as “Wedding photographer in Pune”. It’s the first thing people read, and Google reads it too.',
      action: 'Write it',
      href: section(header?.id),
    },
    {
      id: 'description',
      label:
        pages.length > 1
          ? 'A description for every page'
          : 'A description for your page',
      done: pages.length > 0 && undescribed.length === 0,
      what: `${
        pages.length > 1 && undescribed.length
          ? `${named(undescribed)} ${undescribed.length === 1 ? 'has' : 'have'} none. `
          : ''
      }Google can show it under your page’s name, and apps show it with your link.`,
      action: 'Write it',
      href:
        undescribed[0] && undescribed[0].path !== ''
          ? `${at}/edit?page=${encodeURIComponent(undescribed[0].id)}`
          : `${at}/settings?open=sharing#sharing`,
    },
    {
      id: 'profiles',
      label: 'Links to your own social accounts',
      done: hasOwnProfiles(pages),
      what: 'They show people, and Google, that this page is really yours.',
      action: 'Add them',
      href: section(first('social-icons')),
    },
    {
      id: 'contact',
      label: 'A way to reach you',
      done: blocks.some(reaches),
      what: 'Add a contact form, a message button or your email, so people can ask before they buy or book.',
      action: 'Add one',
      href: section(first('contact-form') ?? first('message-card')),
    },
    {
      id: 'pictures',
      label: 'Every picture described in words',
      done: pictures.length === 0,
      what: `${pictures.length === 1 ? '1 picture has' : `${pictures.length} pictures have`} no words. People who can’t see a picture hear them read out, and Google reads them.`,
      action: 'Describe it',
      href: pictures[0] ? settingHref(workspaceId, pictures[0]) : section(''),
    },
    {
      id: 'readable',
      label: 'Words that are easy to read',
      done: hardToRead.length === 0,
      what: `${hardToRead.length === 1 ? '1 thing' : `${hardToRead.length} things`} may be hard for some people to read or use, such as words too close in colour to what’s behind them.`,
      action: 'See it',
      href: hardToRead[0]
        ? settingHref(workspaceId, hardToRead[0])
        : section(''),
    },
    ...(needsPrivacy
      ? [
          {
            id: 'privacy' as const,
            label: 'A Privacy policy',
            done: draftPrivacyReminder(draft, written) === null,
            what:
              needsPrivacy === 'sells'
                ? 'Your page sells, so say what you do with buyers’ details.'
                : 'Your page asks for people’s details, so say what you do with them.',
            action: 'Add it',
            href: `${at}/settings?open=policies#policies`,
          },
        ]
      : []),
    {
      id: 'questions',
      label: `Answers to ${ENOUGH_QUESTIONS} common questions`,
      done: questions >= ENOUGH_QUESTIONS,
      what: `${questions ? `You have ${questions}. ` : ''}Write down what people ask you most, in a Questions and answers section.`,
      action: questions ? 'Add more' : 'Add them',
      href: section(first('faq-list')),
    },
    ...(morePages || others.length
      ? [
          {
            id: 'more' as const,
            label: 'A page to read beside Home',
            done: others.some((page) => lettersOn(page) >= ENOUGH_LETTERS),
            what: 'A few paragraphs about you, or a short guide, give people more ways to find you than links alone.',
            action: 'Write one',
            href: others[0]
              ? `${at}/edit?page=${encodeURIComponent(others[0].id)}`
              : `${at}/edit`,
          },
        ]
      : []),
  ];
}
