/**
 * Sections only members see (#383). A section's setting `membersOnly` says
 * who: any member, or members of one tier and every tier above it. Such a
 * section is taken out of everything a visitor is sent before anything
 * else reads the page (`publicSnapshot`), and drawn only on the page's
 * members area, for a member whose tier opens it.
 *
 * Pure, so the app, the sites Worker and node's test runner share it.
 */

/** The setting's name, beside a section's own. */
export const MEMBERS_ONLY = 'membersOnly';
/** Its value for every member, whatever their tier. */
export const ANY_MEMBER = 'all';

const TIER = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Who a section is for: `all`, a tier's id, or null for everyone. Anything
 * else kept under the name is read as a tier nobody has, so a section that
 * was ever meant for members never goes public by a bad value.
 */
export function membersOnlyOf(props: unknown): string | null {
  if (typeof props !== 'object' || !props) return null;
  const value = (props as Record<string, unknown>)[MEMBERS_ONLY];
  if (value === undefined || value === null) return null;
  return typeof value === 'string' && TIER.test(value) ? value : '-';
}

/** What a save keeps for the setting: a real value, or nothing. */
export const membersOnlyValue = (value: unknown): string | null =>
  typeof value === 'string' && TIER.test(value) ? value : null;

/**
 * Sections that can't be for members only: the profile, which is who the
 * page is by, and the ones that send, open or sell something, which work on
 * the public page alone.
 */
const FOR_EVERYONE: ReadonlySet<string> = new Set([
  'creator-header',
  'message-card',
  'form-section',
  'contact-form',
  'newsletter-band',
  'locked-link',
]);

/** Whether a section can be for members only; `sells` for one that can sell. */
export const canBeMembersOnly = (type: string, sells: boolean) =>
  !sells && !FOR_EVERYONE.has(type);

interface Sections {
  pages: { blocks: { props: unknown }[] }[];
}

/** Whether a page has any section for members only. */
export const hasMembersOnly = (site: Sections) =>
  site.pages.some((page) =>
    page.blocks.some((block) => membersOnlyOf(block.props) !== null)
  );

/** A site without its members-only sections: all a visitor may be sent. */
export function publicSnapshot<T extends Sections>(site: T): T {
  if (!hasMembersOnly(site)) return site;
  return {
    ...site,
    pages: site.pages.map((page) => ({
      ...page,
      blocks: page.blocks.filter(
        (block) => membersOnlyOf(block.props) === null
      ),
    })),
  };
}

/** The members-only sections `opens` lets this member see, page by page. */
export const membersSections = <B extends { props: unknown }>(
  site: { pages: { blocks: B[] }[] },
  opens: (who: string) => boolean
): B[] =>
  site.pages.flatMap((page) =>
    page.blocks.filter((block) => {
      const who = membersOnlyOf(block.props);
      return who !== null && opens(who);
    })
  );
