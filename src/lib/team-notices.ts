// What a page's team hears about when a teammate changes something visitors
// see: it was published, went back to an earlier version, went offline or
// back, moved, got its own domain, or was deleted or brought back. Everyone
// on the page's team hears but whoever did it. Buildbase delivers each one
// to the bell, and as an email or a push notification, as its console and
// each person's own settings say.
//
// Never about money, buyers or what visitors sent: those go to the owner and
// admins only (docs/ROLES.md, #443), and this helper has no say in who hears.
//
// Buildbase takes a notice only from a signed-in person's session, so these
// are sent as whoever pressed the button. Off unless TEAM_NOTICES is "on"
// (docs/DEPLOY.md): Buildbase has to know the names below first.
//
// Plain TS with relative imports, so plain Node tests use it. Never throws,
// and logs only what came of it: no name, address or note.
import type { NotificationData, ScopedActions } from '@buildbase/sdk';

/** Something the whole team hears about. */
export type TeamNotice =
  /** The draft went live, with the note typed for it, if any. */
  | { kind: 'published'; note: string | null }
  /** An earlier version, `number`, is the live one again. */
  | { kind: 'version-live'; number: number }
  | { kind: 'offline' }
  | { kind: 'online' }
  /** It moved to `address`; `old` sends visitors on for `days` days. */
  | { kind: 'address'; address: string; old: string; days: number }
  /** Its own domain works. */
  | { kind: 'domain'; domain: string }
  /** The owner can bring it back for `days` days. */
  | { kind: 'deleted'; days: number }
  | { kind: 'restored' };

/**
 * Each notice's name at Buildbase, under Notifications > Custom in its
 * console. Set up there, so never renamed here alone.
 */
export const NOTICE_EVENTS = {
  published: 'page_published',
  'version-live': 'page_version_live',
  offline: 'page_offline',
  online: 'page_online',
  address: 'page_address_changed',
  domain: 'page_domain_ready',
  deleted: 'page_deleted',
  restored: 'page_restored',
} as const satisfies Record<TeamNotice['kind'], string>;

/** The most teammates one notice goes to: more than any page's team. */
export const MAX_TOLD = 50;

/** How many go out side by side. */
const AT_ONCE = 5;

const NOTE_LENGTH = 200;

/**
 * Words someone typed, safe in a notice: Buildbase fills in `{{name}}` and
 * the like for each reader, so none is left standing.
 */
const plain = (words: string) =>
  words
    .replace(/[{}]{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The words of a notice, from who did it and the page's name. */
export function noticeWords(
  notice: TeamNotice,
  by: string | null | undefined,
  page: string | null | undefined
): { title: string; message: string } {
  const who = plain(by ?? '') || 'Someone on your team';
  const name = plain(page ?? '') || 'your page';
  switch (notice.kind) {
    case 'published': {
      const note = plain(notice.note ?? '').slice(0, NOTE_LENGTH);
      return {
        title: `${who} published ${name}`,
        message: note
          ? `What changed: ${note}`
          : 'Visitors now see the newest version.',
      };
    }
    case 'version-live':
      return {
        title: `${who} put an earlier version of ${name} back`,
        message: `Visitors now see version ${notice.number}. The draft stays as it is.`,
      };
    case 'offline':
      return {
        title: `${who} took ${name} offline`,
        message:
          'Visitors see that it’s offline until the owner or an admin puts it back.',
      };
    case 'online':
      return {
        title: `${who} put ${name} back online`,
        message: 'Visitors can see it again.',
      };
    case 'address':
      return {
        title: `${who} changed the address of ${name}`,
        message: `It’s now at ${plain(notice.address)}. ${plain(notice.old)} sends visitors there for ${notice.days} days.`,
      };
    case 'domain':
      return {
        title: `${name} has its own domain`,
        message: `${plain(notice.domain)} now shows your page.`,
      };
    case 'deleted':
      return {
        title: `${who} deleted ${name}`,
        message: `The owner can bring it back for ${notice.days} days.`,
      };
    case 'restored':
      return {
        title: `${who} brought ${name} back`,
        message: 'It’s as it was when it was deleted.',
      };
  }
}

/** The screen a notice opens, under the page. Everyone on the team has it. */
const SCREENS: Partial<Record<TeamNotice['kind'], string>> = {
  domain: '/domain',
};

/** What a held action (docs/AGENTS.md) gives the team to hear, if anything. */
export function noticeOfAction(
  tool: string,
  args: Record<string, unknown>,
  outcome: Record<string, unknown>
): TeamNotice | null {
  const text = (value: unknown) =>
    typeof value === 'string' ? value.replace(/^https:\/\//, '') : '';
  const count = (value: unknown) => (typeof value === 'number' ? value : 0);
  switch (tool) {
    case 'publish_draft':
      return {
        kind: 'published',
        note: typeof args.note === 'string' ? args.note : null,
      };
    case 'rollback_version':
      return { kind: 'version-live', number: count(outcome.live_version) };
    case 'set_offline':
      return { kind: outcome.offline === true ? 'offline' : 'online' };
    case 'change_address':
      return {
        kind: 'address',
        address: text(outcome.address),
        old: text(outcome.old_address),
        days: count(outcome.old_address_until_days),
      };
    case 'delete_site':
      return { kind: 'deleted', days: count(outcome.restore_days) };
    case 'restore_site':
      return { kind: 'restored' };
    default:
      return null;
  }
}

/** The Buildbase calls a notice needs, as the person who did it. */
export interface NoticeActions {
  workspace: Pick<ScopedActions['workspace'], 'get'>;
  notification: Pick<ScopedActions['notification'], 'send'>;
}

export interface TellTeamInput {
  workspaceId: string;
  /** The Buildbase user id of whoever did it, who isn't told. */
  by: string;
  notice: TeamNotice;
  /** The app's address, without a trailing slash. */
  appUrl: string;
}

export type TellTeamResult =
  /** Not switched on here. */
  | 'off'
  /** Nobody else is on the team. */
  | 'nobody'
  /** Every teammate's notice was taken. */
  | 'sent'
  /** Some were taken. */
  | 'part'
  | 'failed';

/** Whether these notices are switched on here (docs/DEPLOY.md). */
export const teamNoticesOn = (
  value: string | undefined = process.env.TEAM_NOTICES
) => value?.trim().toLowerCase() === 'on';

/** Someone on the team, as Buildbase lists them: an object or a bare id. */
type Person =
  | { _id?: unknown; id?: unknown; name?: unknown; deleted?: unknown }
  | string
  | null
  | undefined;

const idOf = (person: Person) => {
  const id = typeof person === 'string' ? person : (person?.id ?? person?._id);
  return typeof id === 'string' ? id : '';
};

/**
 * Tells everyone on the page's team but `by`. The team is read when it's
 * sent and never kept, so someone removed hears nothing more. One person's
 * notice failing never stops another's.
 */
export async function tellTeam(
  input: TellTeamInput,
  actions: NoticeActions,
  on = teamNoticesOn()
): Promise<TellTeamResult> {
  if (!on) return 'off';
  const event = NOTICE_EVENTS[input.notice.kind];
  let result: TellTeamResult = 'failed';
  let told = 0;
  let why: string | undefined;
  try {
    const workspace = await actions.workspace.get(input.workspaceId);
    const people = [workspace.createdBy, ...(workspace.users ?? [])].filter(
      (person) => !(person as { deleted?: unknown } | null)?.deleted
    ) as Person[];
    const others = [...new Set(people.map(idOf))]
      .filter((id) => id && id !== input.by)
      .slice(0, MAX_TOLD);
    if (!others.length) return 'nobody';
    const by = people.find(
      (person) =>
        idOf(person) === input.by &&
        typeof person === 'object' &&
        typeof person?.name === 'string'
    ) as { name: string } | undefined;
    const data: NotificationData = {
      ...noticeWords(input.notice, by?.name, workspace.name),
      url: `${input.appUrl}/sites/${encodeURIComponent(input.workspaceId)}${SCREENS[input.notice.kind] ?? ''}`,
      // The newest of its kind takes the place of the one before on a phone.
      tag: `${event}-${input.workspaceId}`,
    };
    for (let at = 0; at < others.length; at += AT_ONCE) {
      const answers = await Promise.allSettled(
        others
          .slice(at, at + AT_ONCE)
          .map((userId) =>
            actions.notification.send(input.workspaceId, event, userId, data)
          )
      );
      told += answers.filter(({ status }) => status === 'fulfilled').length;
      const refused = answers.find((answer) => answer.status === 'rejected');
      if (refused) why = codeOf(refused.reason);
      // Buildbase doesn't have this notice yet: it'd refuse the rest too.
      if (why === 'NOTIFICATION_EVENT_NOT_SET_UP') break;
    }
    result = told === others.length ? 'sent' : told ? 'part' : 'failed';
  } catch (error) {
    why = codeOf(error);
  }
  console.log(
    JSON.stringify({
      message: 'Team notice',
      event,
      result,
      told,
      ...(why ? { why } : {}),
    })
  );
  return result;
}

/** Buildbase's code or status for a refusal, never its words. */
function codeOf(error: unknown) {
  const { code, status } = (error ?? {}) as {
    code?: unknown;
    status?: unknown;
  };
  if (typeof code === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(code))
    return code;
  return typeof status === 'number' ? String(status) : 'error';
}
