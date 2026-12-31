/*
 * The guides the Help screen shows, read from docs/help/ when the app is
 * built: next.config.ts imports `.md` files as plain text, so the guides
 * travel inside the Worker and nothing is read from disk at run time.
 *
 * To add a guide, write docs/help/<slug>.md and add it here, in the order
 * the Help screen lists them. src/lib/help.test.ts fails while a file in
 * docs/help/ is missing from this list.
 */
import aiAgents from '../../docs/help/ai-agents.md';
import answers from '../../docs/help/answers.md';
import brand from '../../docs/help/brand.md';
import courses from '../../docs/help/courses.md';
import emailTools from '../../docs/help/email-tools.md';
import editing from '../../docs/help/editing.md';
import freeDownloads from '../../docs/help/free-downloads.md';
import gettingStarted from '../../docs/help/getting-started.md';
import google from '../../docs/help/google.md';
import guest from '../../docs/help/guest.md';
import morePages from '../../docs/help/more-pages.md';
import moving from '../../docs/help/moving.md';
import notifications from '../../docs/help/notifications.md';
import pageTools from '../../docs/help/page-tools.md';
import otherApps from '../../docs/help/other-apps.md';
import ownDomain from '../../docs/help/own-domain.md';
import policies from '../../docs/help/policies.md';
import previewLink from '../../docs/help/preview-link.md';
import publishing from '../../docs/help/publishing.md';
import selling from '../../docs/help/selling.md';
import sellingDownloads from '../../docs/help/selling-downloads.md';
import sellingTax from '../../docs/help/selling-tax.md';
import shortLinks from '../../docs/help/short-links.md';
import signingIn from '../../docs/help/signing-in.md';
import sites from '../../docs/help/sites.md';
import stats from '../../docs/help/stats.md';
import team from '../../docs/help/team.md';
import versions from '../../docs/help/versions.md';
import { agentsOn } from './buildbase-config';
import { guideShown } from './help-docs';
import {
  readGuide,
  type Guide,
  type GuideEntry,
  type GuideTitle,
} from './help';

const SOURCES = {
  'signing-in': signingIn,
  'getting-started': gettingStarted,
  moving,
  guest,
  sites,
  'more-pages': morePages,
  team,
  notifications,
  editing,
  brand,
  publishing,
  policies,
  selling,
  'selling-downloads': sellingDownloads,
  // Only where creators make courses (COURSES).
  courses,
  'selling-tax': sellingTax,
  'free-downloads': freeDownloads,
  'short-links': shortLinks,
  'own-domain': ownDomain,
  google,
  stats,
  answers,
  'page-tools': pageTools,
  'email-tools': emailTools,
  'other-apps': otherApps,
  'preview-link': previewLink,
  versions,
  // Only where creators can connect agents (agentsOn).
  'ai-agents': aiAgents,
} as const;

export type GuideSlug = keyof typeof SOURCES;

export const GUIDES: readonly Guide[] = Object.entries(SOURCES)
  .filter(([slug]) =>
    guideShown(slug, { agentsOn, coursesOn: process.env.COURSES === 'on' })
  )
  .map(([slug, source]) => readGuide(slug, source));

/**
 * What every screen carries: enough to name a Help link. The guides
 * themselves come from /help/guides.json when the panel opens.
 */
export const GUIDE_TITLES: readonly GuideTitle[] = GUIDES.map(
  ({ slug, title }) => ({ slug, title })
);

/** A guide by its slug, or undefined. */
export const findGuide = (slug: string) =>
  GUIDES.find((guide) => guide.slug === slug);

/** What the list and its search need, without the drawn blocks. */
export const GUIDE_ENTRIES: GuideEntry[] = GUIDES.map(
  ({ slug, title, summary, headings, body }) => ({
    slug,
    title,
    summary,
    headings,
    body,
  })
);
