// Who is on the Levuche team (#33): a signed-in person whose Buildbase user
// id is in the Worker's STAFF_USER_IDS setting, or whose verified email is
// at one of the domains in STAFF_EMAIL_DOMAINS (both comma-separated, set by
// the owner with `wrangler secret put`, docs/DEPLOY.md; not in the repo).
// With neither set, nobody is staff and the staff screens are "not found".
// No Next.js here, so it's tested on its own; requireStaff is in
// ./staff-session.ts.

const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean);

export function staffIds(value = process.env.STAFF_USER_IDS) {
  return new Set(list(value));
}

/** Domains as typed (`levuche.com` or `@levuche.com`), lower-case. */
export function staffDomains(value = process.env.STAFF_EMAIL_DOMAINS) {
  return new Set(list(value).map((one) => one.replace(/^@/, '').toLowerCase()));
}

/** What the staff check reads from Buildbase's profile. */
export interface StaffCandidate {
  id: string;
  email?: string | null;
  /** Only a verified address counts: anyone can type one at sign-up. */
  emailVerified?: boolean;
  isAnonymous?: boolean;
  /** A console owner signed in as this person: never staff that way. */
  impersonation?: unknown;
}

export function isStaff(
  user: StaffCandidate,
  settings: { ids?: string; domains?: string } = {}
): boolean {
  if (!user.id || user.impersonation) return false;
  if (staffIds(settings.ids).has(user.id)) return true;
  if (user.isAnonymous || user.emailVerified !== true || !user.email)
    return false;
  const email = user.email.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  // Exactly the domain: `x@levuche.com.evil.io` and `x@sub.levuche.com`
  // don't count.
  return at > 0 && staffDomains(settings.domains).has(email.slice(at + 1));
}

/**
 * Who may write levuche.com's showcase stories through an agent: someone on
 * the team (isStaff) who is also in the Worker's SHOWCASE_PUBLISHERS setting
 * (comma-separated, set by the owner with `wrangler secret put`,
 * docs/DEPLOY.md). Each entry is a Buildbase user id, an email
 * (`sam@levuche.com`) or every address at a domain (`*@levuche.com` or
 * `@levuche.com`). Emails count only when verified, exactly as typed (no
 * sub-domains), and never for a console owner signed in as someone else.
 * With SHOWCASE_PUBLISHERS left unset (or empty), everyone on the team is a
 * publisher (owner, 9 Dec 2026): the staff settings are the one list.
 */
export function isShowcasePublisher(
  user: StaffCandidate,
  settings: { ids?: string; domains?: string; publishers?: string } = {}
): boolean {
  if (!isStaff(user, settings)) return false;
  const entries = list(
    settings.publishers ?? process.env.SHOWCASE_PUBLISHERS
  ).map((one) => one.toLowerCase());
  if (!entries.length) return true;
  if (entries.includes(user.id.toLowerCase())) return true;
  if (user.isAnonymous || user.emailVerified !== true || !user.email)
    return false;
  const email = user.email.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at <= 0) return false;
  const domain = email.slice(at + 1);
  return entries.some((entry) => {
    // `*@levuche.com` or `@levuche.com`: every address at that domain.
    const wildcard = /^\*?@([^@]+)$/.exec(entry);
    return wildcard ? wildcard[1] === domain : entry === email;
  });
}

/**
 * A Levuche admin (owner, 9 Dec 2026): someone on the team (isStaff) whose
 * Buildbase user id is also in the Worker's STAFF_ADMIN_IDS setting
 * (comma-separated, set by the owner with `wrangler secret put`,
 * docs/DEPLOY.md). Ids only: an email or domain never makes an admin. With
 * the setting unset, nobody is an admin. Only an admin may override a
 * showcase removal made by someone who wasn't a signed-in team member
 * (showcase-takedowns.ts), which may have been the creator.
 */
export function isStaffAdmin(
  user: StaffCandidate,
  settings: { ids?: string; domains?: string; admins?: string } = {}
): boolean {
  if (!isStaff(user, settings)) return false;
  return list(settings.admins ?? process.env.STAFF_ADMIN_IDS).includes(user.id);
}
