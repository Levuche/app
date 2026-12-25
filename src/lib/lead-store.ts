/*
 * The lead dashboard in the database (migration 0040): leads, their
 * social accounts, research batches and the history of every change. The
 * rules are in leads.ts.
 *
 * Only the Levuche team reaches these (every screen, API route and MCP
 * tool checks isStaff first). Every write adds one lead_events row with
 * who made it and whether a person or an AI agent did (G7).
 */
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import {
  LEAD_PLATFORMS,
  allowedMoves,
  cleanDate,
  cleanText,
  isLeadPlatform,
  isLeadStatus,
  isPriority,
  LIMITS,
  moveProblem,
  parseAccount,
  parseFollowers,
  STATUS_NAMES,
  type LeadActor,
  type LeadPlatform,
  type LeadPriority,
  type LeadStatus,
  type ParsedAccount,
} from './leads.ts';
import { tellTeamLeadMoved } from './team-slack.ts';

/** Writes one team member (or their agent) can make a minute. */
export const WRITES_PER_MINUTE = 60;

export interface Lead {
  id: string;
  displayName: string;
  niche: string | null;
  language: string | null;
  country: string | null;
  status: LeadStatus;
  statusReason: string | null;
  lookAgainOn: string | null;
  priority: LeadPriority;
  researchBatchId: string | null;
  siteId: string | null;
  notes: string | null;
  ownerId: string | null;
  createdBy: string;
  createdVia: 'person' | 'agent';
  createdAt: string;
  updatedAt: string;
  lastContactedAt: string | null;
}

export interface LeadAccount {
  id: string;
  leadId: string;
  platform: LeadPlatform;
  handle: string;
  url: string;
  followers: number | null;
  followersCheckedAt: string | null;
  source: string | null;
  isPrimary: boolean;
  hasLinkPage: boolean;
  canMessage: 'yes' | 'no' | 'unknown';
  createdAt: string;
  updatedAt: string;
}

export interface LeadEvent {
  id: string;
  leadId: string;
  type:
    | 'created'
    | 'edited'
    | 'status'
    | 'account_added'
    | 'account_changed'
    | 'account_removed'
    | 'seen_again'
    | 'site_linked'
    | 'site_unlinked'
    | 'showcase_made'
    | 'showcase_tested'
    | 'share_link_made';
  fromValue: string | null;
  toValue: string | null;
  userId: string;
  via: 'person' | 'agent' | 'system';
  clientId: string | null;
  batchId: string | null;
  note: string | null;
  at: string;
}

const LEAD_COLUMNS = `id, display_name AS displayName, niche, language, country,
  status, status_reason AS statusReason, look_again_on AS lookAgainOn,
  priority, research_batch_id AS researchBatchId, site_id AS siteId, notes,
  owner_id AS ownerId, created_by AS createdBy, created_via AS createdVia,
  created_at AS createdAt, updated_at AS updatedAt,
  last_contacted_at AS lastContactedAt`;

const ACCOUNT_COLUMNS = `id, lead_id AS leadId, platform, handle, url,
  followers, followers_checked_at AS followersCheckedAt, source,
  is_primary AS isPrimary, has_link_page AS hasLinkPage,
  can_message AS canMessage, created_at AS createdAt, updated_at AS updatedAt`;

type AccountRow = Omit<LeadAccount, 'isPrimary' | 'hasLinkPage'> & {
  isPrimary: number;
  hasLinkPage: number;
};
const account = (row: AccountRow): LeadAccount => ({
  ...row,
  isPrimary: row.isPrimary === 1,
  hasLinkPage: row.hasLinkPage === 1,
});

const now = () => new Date().toISOString();

export const clip = (value: string | null | undefined) =>
  value == null ? null : value.length > 500 ? `${value.slice(0, 499)}…` : value;

/** The history row every write adds. */
export function event(
  db: D1Database,
  leadId: string,
  actor: LeadActor,
  type: LeadEvent['type'],
  values: {
    from?: string | null;
    to?: string | null;
    note?: string | null;
    batchId?: string | null;
  } = {}
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO lead_events (id, lead_id, type, from_value, to_value,
       user_id, via, client_id, batch_id, note)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
    )
    .bind(
      crypto.randomUUID(),
      leadId,
      type,
      clip(values.from),
      clip(values.to),
      actor.userId,
      actor.via,
      actor.via === 'agent' ? (actor.clientId ?? null) : null,
      values.batchId ?? null,
      clip(values.note)
    );
}

/**
 * True when this team member has made WRITES_PER_MINUTE changes (lead
 * changes and research batches) in the last minute, by hand and by agent
 * together: a runaway agent stops there.
 */
export async function overWriteLimit(
  db: D1Database,
  userId: string,
  at = new Date()
): Promise<boolean> {
  const since = new Date(at.getTime() - 60_000).toISOString();
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM lead_events WHERE user_id = ?1 AND at > ?2) +
         (SELECT COUNT(*) FROM research_batches
          WHERE created_by = ?1 AND created_at > ?2) AS n`
    )
    .bind(userId, since)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= WRITES_PER_MINUTE;
}

/** A lead that already holds one of the accounts asked about. */
export interface LeadMatch {
  leadId: string;
  displayName: string;
  status: LeadStatus;
  platform: LeadPlatform;
  handle: string;
}

/** The leads holding any of these accounts (the duplicate check). */
export async function leadsWithAccounts(
  db: D1Database,
  accounts: { platform: LeadPlatform; handle: string }[]
): Promise<LeadMatch[]> {
  if (accounts.length === 0) return [];
  const pairs = accounts.slice(0, 20);
  const where = pairs
    .map((_, i) => `(a.platform = ?${i * 2 + 1} AND a.handle = ?${i * 2 + 2})`)
    .join(' OR ');
  const { results } = await db
    .prepare(
      `SELECT a.lead_id AS leadId, l.display_name AS displayName, l.status,
       a.platform, a.handle FROM lead_accounts a
       JOIN leads l ON l.id = a.lead_id WHERE ${where}`
    )
    .bind(...pairs.flatMap((p) => [p.platform, p.handle]))
    .all<LeadMatch>();
  return results;
}

/** What find_lead and the lookup endpoint answer. */
export interface FoundLead {
  id: string;
  displayName: string;
  status: LeadStatus;
  /** How it matched: the account typed, or the name. */
  matched: string;
  accounts: { platform: LeadPlatform; handle: string }[];
}

/**
 * Finds leads by handles, links or names (A9). Each query that reads as an
 * account (a link, or a handle with its platform given) is matched exactly
 * after normalizing, and so is "@handle" on any platform. Only a name, or a
 * handle nobody has just as typed, reads through the list (#1508).
 */
export async function findLeads(
  db: D1Database,
  queries: string[],
  platform?: LeadPlatform | null
): Promise<FoundLead[]> {
  const found = new Map<string, FoundLead>();
  const accounts: ParsedAccount[] = [];
  const words: string[] = [];
  const handles: string[] = [];
  for (const raw of queries.slice(0, 20)) {
    const text = cleanText(raw)?.slice(0, 200);
    if (!text) continue;
    const parsed = parseAccount(text, platform ?? null);
    if (parsed.ok) accounts.push(parsed.account);
    else if (/^@\S+$/.test(text)) handles.push(text.slice(1).toLowerCase());
    else words.push(text.replace(/^@/, '').toLowerCase());
  }
  const exact = async (some: { platform: LeadPlatform; handle: string }[]) => {
    const matches = await leadsWithAccounts(db, some);
    for (const match of matches)
      found.set(match.leadId, {
        id: match.leadId,
        displayName: match.displayName,
        status: match.status,
        matched: `${match.platform}:${match.handle}`,
        accounts: [],
      });
    return matches.length > 0;
  };
  await exact(accounts);
  for (const handle of handles)
    if (
      !(await exact(LEAD_PLATFORMS.map((one) => ({ platform: one, handle }))))
    )
      words.push(handle);
  for (const word of words) {
    const like = `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const { results } = await db
      .prepare(
        `SELECT l.id, l.display_name AS displayName, l.status FROM leads l
         WHERE lower(l.display_name) LIKE ?1 ESCAPE '\\'
         OR EXISTS (SELECT 1 FROM lead_accounts a WHERE a.lead_id = l.id
                    AND a.handle LIKE ?1 ESCAPE '\\')
         ORDER BY l.updated_at DESC LIMIT 20`
      )
      .bind(like)
      .all<{ id: string; displayName: string; status: LeadStatus }>();
    for (const row of results)
      if (!found.has(row.id))
        found.set(row.id, { ...row, matched: word, accounts: [] });
  }
  const ids = [...found.keys()].slice(0, 50);
  if (ids.length) {
    const { results } = await db
      .prepare(
        `SELECT lead_id AS leadId, platform, handle FROM lead_accounts
         WHERE lead_id IN (${ids.map((_, i) => `?${i + 1}`).join(',')})
         ORDER BY is_primary DESC, created_at`
      )
      .bind(...ids)
      .all<{ leadId: string; platform: LeadPlatform; handle: string }>();
    for (const row of results)
      found
        .get(row.leadId)
        ?.accounts.push({ platform: row.platform, handle: row.handle });
  }
  return [...found.values()].slice(0, 50);
}

/** One account as the team types it in a form or an agent sends it. */
export interface AccountInput {
  /** A profile link, or a handle with its platform. */
  link: string;
  platform?: string | null;
  followers?: string | number | null;
  source?: string | null;
  isPrimary?: boolean;
  hasLinkPage?: boolean;
  canMessage?: string | null;
}

interface CleanAccount extends ParsedAccount {
  followers: number | null;
  source: string | null;
  isPrimary: boolean;
  hasLinkPage: boolean;
  canMessage: 'yes' | 'no' | 'unknown';
}

/** A problem with what was typed, with the field it is about. */
export interface FieldProblem {
  field: string;
  problem: string;
}

function cleanAccount(
  input: AccountInput,
  field: string
): CleanAccount | FieldProblem {
  const platform =
    input.platform == null || input.platform === ''
      ? null
      : isLeadPlatform(input.platform)
        ? input.platform
        : undefined;
  if (platform === undefined)
    return { field, problem: 'Pick a platform from the list.' };
  const parsed = parseAccount(input.link, platform);
  if (!parsed.ok) return { field, problem: parsed.problem };
  const followers = parseFollowers(input.followers ?? null);
  if (followers === 'bad')
    return {
      field,
      problem: 'Write followers as a number, like 12400 or 12.4k.',
    };
  const source = cleanText(input.source ?? null);
  if (source && source.length > LIMITS.source)
    return {
      field,
      problem: `Keep where the figure came from under ${LIMITS.source} characters.`,
    };
  const canMessage =
    input.canMessage === 'yes' || input.canMessage === 'no'
      ? input.canMessage
      : 'unknown';
  return {
    ...parsed.account,
    followers,
    source,
    isPrimary: input.isPrimary === true,
    hasLinkPage: input.hasLinkPage === true,
    canMessage,
  };
}

const isProblem = (value: unknown): value is FieldProblem =>
  typeof value === 'object' && value !== null && 'problem' in value;

/** The lead's own fields as typed. */
export interface LeadFields {
  displayName?: string | null;
  niche?: string | null;
  language?: string | null;
  country?: string | null;
  priority?: string | null;
  notes?: string | null;
}

interface CleanFields {
  displayName?: string;
  niche?: string | null;
  language?: string | null;
  country?: string | null;
  priority?: LeadPriority;
  notes?: string | null;
}

/** Only the fields given are read, so an edit can change one of them. */
function cleanFields(
  input: LeadFields,
  creating: boolean
): CleanFields | FieldProblem {
  const out: CleanFields = {};
  if (creating || input.displayName !== undefined) {
    const name = cleanText(input.displayName);
    if (!name)
      return { field: 'displayName', problem: 'Add the creator’s name.' };
    if (name.length > LIMITS.name)
      return {
        field: 'displayName',
        problem: `Keep the name under ${LIMITS.name} characters.`,
      };
    out.displayName = name;
  }
  for (const key of ['niche', 'language', 'country'] as const) {
    if (input[key] === undefined) continue;
    const text = cleanText(input[key]);
    if (text && text.length > LIMITS[key])
      return {
        field: key,
        problem: `Keep the ${key} under ${LIMITS[key]} characters.`,
      };
    out[key] = text;
  }
  if (input.notes !== undefined) {
    const notes = cleanText(input.notes, true);
    if (notes && notes.length > LIMITS.notes)
      return {
        field: 'notes',
        problem: `Keep notes under ${LIMITS.notes} characters.`,
      };
    out.notes = notes;
  }
  if (
    input.priority !== undefined &&
    input.priority !== null &&
    input.priority !== ''
  ) {
    if (!isPriority(input.priority))
      return { field: 'priority', problem: 'Pick low, medium or high.' };
    out.priority = input.priority;
  }
  return out;
}

const isUnique = (error: unknown) =>
  /UNIQUE constraint failed/i.test(String((error as Error)?.message ?? error));

export type CreateLead =
  | {
      ok: true;
      id: string;
      /** Leads marked do not contact with the same name (A11). */
      doNotContactSameName: { id: string; displayName: string }[];
    }
  | { ok: false; kind: 'invalid'; problems: FieldProblem[] }
  /** An account is already a lead's: nothing was saved (A3, A6, A9). */
  | { ok: false; kind: 'duplicate'; matches: LeadMatch[] }
  | { ok: false; kind: 'no-batch' }
  | { ok: false; kind: 'limited' };

/**
 * Saves a new lead with its accounts, as researched, in one write. If any
 * account is already a lead's, nothing is saved and the lead holding it is
 * returned; when a research batch is given, that lead's history notes it
 * was found again by the batch (A10). The unique index on platform and
 * handle settles two saves at the same moment (A6).
 */
export async function createLead(
  db: D1Database,
  input: LeadFields & {
    accounts: AccountInput[];
    researchBatchId?: string | null;
  },
  actor: LeadActor
): Promise<CreateLead> {
  const fields = cleanFields(input, true);
  const problems: FieldProblem[] = [];
  if (isProblem(fields)) problems.push(fields);
  const accounts: CleanAccount[] = [];
  if (!Array.isArray(input.accounts) || input.accounts.length === 0)
    problems.push({
      field: 'accounts',
      problem: 'Add at least one social account.',
    });
  else if (input.accounts.length > 12)
    problems.push({
      field: 'accounts',
      problem: 'A lead takes at most 12 accounts.',
    });
  else
    input.accounts.forEach((one, i) => {
      const clean = cleanAccount(one, `accounts.${i}`);
      if (isProblem(clean)) problems.push(clean);
      else if (
        accounts.some(
          (a) => a.platform === clean.platform && a.handle === clean.handle
        )
      )
        problems.push({
          field: `accounts.${i}`,
          problem: 'This account is in the list twice.',
        });
      else accounts.push(clean);
    });
  if (problems.length || isProblem(fields))
    return { ok: false, kind: 'invalid', problems };

  const batchId = cleanText(input.researchBatchId ?? null);
  if (batchId) {
    const batch = await db
      .prepare('SELECT 1 AS yes FROM research_batches WHERE id = ?1')
      .bind(batchId)
      .first();
    if (!batch) return { ok: false, kind: 'no-batch' };
  }
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };

  const duplicate = async (): Promise<CreateLead> => {
    const matches = await leadsWithAccounts(db, accounts);
    if (batchId)
      await db.batch(
        [...new Set(matches.map((m) => m.leadId))].map((leadId) =>
          event(db, leadId, actor, 'seen_again', {
            batchId,
            note: 'Found again by research',
          })
        )
      );
    return { ok: false, kind: 'duplicate', matches };
  };
  if ((await leadsWithAccounts(db, accounts)).length) return duplicate();

  if (!accounts.some((a) => a.isPrimary)) accounts[0].isPrimary = true;
  else {
    let seen = false;
    for (const a of accounts) {
      if (a.isPrimary && seen) a.isPrimary = false;
      if (a.isPrimary) seen = true;
    }
  }
  const id = crypto.randomUUID();
  const at = now();
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO leads (id, display_name, niche, language, country,
           priority, research_batch_id, notes, created_by, created_via,
           created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`
        )
        .bind(
          id,
          fields.displayName!,
          fields.niche ?? null,
          fields.language ?? null,
          fields.country ?? null,
          fields.priority ?? 'medium',
          batchId,
          fields.notes ?? null,
          actor.userId,
          actor.via,
          at
        ),
      ...accounts.map((a) => insertAccount(db, id, a, at)),
      event(db, id, actor, 'created', {
        to: accounts.map((a) => `${a.platform}:${a.handle}`).join(', '),
        batchId,
      }),
    ]);
  } catch (error) {
    if (isUnique(error)) return duplicate();
    throw error;
  }
  const { results } = await db
    .prepare(
      `SELECT id, display_name AS displayName FROM leads
       WHERE status = 'do_not_contact' AND id != ?1
       AND lower(display_name) = lower(?2) LIMIT 5`
    )
    .bind(id, fields.displayName!)
    .all<{ id: string; displayName: string }>();
  return { ok: true, id, doNotContactSameName: results };
}

function insertAccount(
  db: D1Database,
  leadId: string,
  a: CleanAccount,
  at: string
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO lead_accounts (id, lead_id, platform, handle, url,
       followers, followers_checked_at, source, is_primary, has_link_page,
       can_message, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`
    )
    .bind(
      crypto.randomUUID(),
      leadId,
      a.platform,
      a.handle,
      a.url,
      a.followers,
      a.followers === null ? null : at,
      a.source,
      a.isPrimary ? 1 : 0,
      a.hasLinkPage ? 1 : 0,
      a.canMessage,
      at
    );
}

/** A lead, its accounts and its latest history. */
export interface LeadDetail {
  lead: Lead;
  accounts: LeadAccount[];
  events: LeadEvent[];
}

export async function getLead(
  db: D1Database,
  id: string
): Promise<LeadDetail | null> {
  const [lead, accounts, events] = await db.batch([
    db.prepare(`SELECT ${LEAD_COLUMNS} FROM leads WHERE id = ?1`).bind(id),
    db
      .prepare(
        `SELECT ${ACCOUNT_COLUMNS} FROM lead_accounts WHERE lead_id = ?1
         ORDER BY is_primary DESC, created_at, platform`
      )
      .bind(id),
    db
      .prepare(
        `SELECT id, lead_id AS leadId, type, from_value AS fromValue,
         to_value AS toValue, user_id AS userId, via, client_id AS clientId,
         batch_id AS batchId, note, at FROM lead_events WHERE lead_id = ?1
         ORDER BY at DESC, rowid DESC LIMIT 100`
      )
      .bind(id),
  ]);
  const row = lead.results[0] as Lead | undefined;
  if (!row) return null;
  return {
    lead: row,
    accounts: (accounts.results as AccountRow[]).map(account),
    events: events.results as LeadEvent[],
  };
}

export type ChangeLead =
  | { ok: true; changed: number }
  | { ok: false; kind: 'invalid'; problems: FieldProblem[] }
  | { ok: false; kind: 'not-found' }
  /** Marked do not contact: read-only until an admin lifts it (B9). */
  | { ok: false; kind: 'locked' }
  | { ok: false; kind: 'duplicate'; matches: LeadMatch[] }
  | { ok: false; kind: 'limited' };

const FIELD_COLUMNS: Record<keyof CleanFields, string> = {
  displayName: 'display_name',
  niche: 'niche',
  language: 'language',
  country: 'country',
  priority: 'priority',
  notes: 'notes',
};

/** Changes a lead's own fields, each change in its history. */
export async function updateLead(
  db: D1Database,
  id: string,
  input: LeadFields,
  actor: LeadActor
): Promise<ChangeLead> {
  const fields = cleanFields(input, false);
  if (isProblem(fields))
    return { ok: false, kind: 'invalid', problems: [fields] };
  const detail = await getLead(db, id);
  if (!detail) return { ok: false, kind: 'not-found' };
  if (detail.lead.status === 'do_not_contact')
    return { ok: false, kind: 'locked' };
  const changes = (Object.keys(fields) as (keyof CleanFields)[]).filter(
    (key) => (fields[key] ?? null) !== (detail.lead[key] ?? null)
  );
  if (changes.length === 0) return { ok: true, changed: 0 };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = now();
  await db.batch([
    db
      .prepare(
        `UPDATE leads SET ${changes.map((key, i) => `${FIELD_COLUMNS[key]} = ?${i + 3}`).join(', ')},
         updated_at = ?2 WHERE id = ?1`
      )
      .bind(id, at, ...changes.map((key) => fields[key] ?? null)),
    ...changes.map((key) =>
      event(db, id, actor, 'edited', {
        note: key,
        from: detail.lead[key] ?? null,
        to: fields[key] ?? null,
      })
    ),
  ]);
  return { ok: true, changed: changes.length };
}

/** Adds one account to a lead (refused if any lead holds it already). */
export async function addAccount(
  db: D1Database,
  leadId: string,
  input: AccountInput,
  actor: LeadActor
): Promise<ChangeLead> {
  const clean = cleanAccount(input, 'link');
  if (isProblem(clean))
    return { ok: false, kind: 'invalid', problems: [clean] };
  const detail = await getLead(db, leadId);
  if (!detail) return { ok: false, kind: 'not-found' };
  if (detail.lead.status === 'do_not_contact')
    return { ok: false, kind: 'locked' };
  const existing = await leadsWithAccounts(db, [clean]);
  if (existing.length)
    return { ok: false, kind: 'duplicate', matches: existing };
  if (detail.accounts.length >= 12)
    return {
      ok: false,
      kind: 'invalid',
      problems: [
        { field: 'link', problem: 'A lead takes at most 12 accounts.' },
      ],
    };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  if (detail.accounts.length === 0) clean.isPrimary = true;
  const at = now();
  try {
    await db.batch([
      ...(clean.isPrimary
        ? [
            db
              .prepare(
                'UPDATE lead_accounts SET is_primary = 0, updated_at = ?2 WHERE lead_id = ?1'
              )
              .bind(leadId, at),
          ]
        : []),
      insertAccount(db, leadId, clean, at),
      touch(db, leadId, at),
      event(db, leadId, actor, 'account_added', {
        to: `${clean.platform}:${clean.handle}`,
      }),
    ]);
  } catch (error) {
    if (isUnique(error))
      return {
        ok: false,
        kind: 'duplicate',
        matches: await leadsWithAccounts(db, [clean]),
      };
    throw error;
  }
  return { ok: true, changed: 1 };
}

const touch = (db: D1Database, leadId: string, at: string) =>
  db.prepare('UPDATE leads SET updated_at = ?2 WHERE id = ?1').bind(leadId, at);

/**
 * Changes one account's details: its link (checked again for duplicates),
 * followers, where the figure came from, and the three flags.
 */
export async function updateAccount(
  db: D1Database,
  leadId: string,
  accountId: string,
  input: Partial<AccountInput>,
  actor: LeadActor
): Promise<ChangeLead> {
  const detail = await getLead(db, leadId);
  if (!detail) return { ok: false, kind: 'not-found' };
  const current = detail.accounts.find((a) => a.id === accountId);
  if (!current) return { ok: false, kind: 'not-found' };
  if (detail.lead.status === 'do_not_contact')
    return { ok: false, kind: 'locked' };
  const clean = cleanAccount(
    {
      link: input.link ?? current.url,
      platform: input.platform ?? current.platform,
      followers:
        input.followers === undefined ? current.followers : input.followers,
      source: input.source === undefined ? current.source : input.source,
      isPrimary: input.isPrimary ?? current.isPrimary,
      hasLinkPage: input.hasLinkPage ?? current.hasLinkPage,
      canMessage: input.canMessage ?? current.canMessage,
    },
    'link'
  );
  if (isProblem(clean))
    return { ok: false, kind: 'invalid', problems: [clean] };
  const moved =
    clean.platform !== current.platform || clean.handle !== current.handle;
  if (moved) {
    const existing = await leadsWithAccounts(db, [clean]);
    if (existing.length)
      return { ok: false, kind: 'duplicate', matches: existing };
  }
  const changes: string[] = [];
  if (moved)
    changes.push(
      `${current.platform}:${current.handle} → ${clean.platform}:${clean.handle}`
    );
  if (clean.followers !== current.followers)
    changes.push(
      `followers ${current.followers ?? '—'} → ${clean.followers ?? '—'}`
    );
  if (clean.source !== current.source) changes.push('source');
  if (clean.isPrimary !== current.isPrimary)
    changes.push(clean.isPrimary ? 'made primary' : 'not primary');
  if (clean.hasLinkPage !== current.hasLinkPage)
    changes.push(clean.hasLinkPage ? 'has a link page' : 'no link page');
  if (clean.canMessage !== current.canMessage)
    changes.push(`can message: ${clean.canMessage}`);
  if (changes.length === 0) return { ok: true, changed: 0 };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = now();
  try {
    await db.batch([
      ...(clean.isPrimary && !current.isPrimary
        ? [
            db
              .prepare(
                'UPDATE lead_accounts SET is_primary = 0, updated_at = ?2 WHERE lead_id = ?1'
              )
              .bind(leadId, at),
          ]
        : []),
      db
        .prepare(
          `UPDATE lead_accounts SET platform = ?3, handle = ?4, url = ?5,
           followers = ?6,
           followers_checked_at = CASE WHEN ?6 IS NULL THEN NULL
             WHEN ?6 IS followers THEN followers_checked_at ELSE ?11 END,
           source = ?7, is_primary = ?8, has_link_page = ?9, can_message = ?10,
           updated_at = ?11 WHERE id = ?1 AND lead_id = ?2`
        )
        .bind(
          accountId,
          leadId,
          clean.platform,
          clean.handle,
          clean.url,
          clean.followers,
          clean.source,
          clean.isPrimary ? 1 : 0,
          clean.hasLinkPage ? 1 : 0,
          clean.canMessage,
          at
        ),
      touch(db, leadId, at),
      event(db, leadId, actor, 'account_changed', {
        from: `${current.platform}:${current.handle}`,
        note: changes.join('; '),
      }),
    ]);
  } catch (error) {
    if (isUnique(error))
      return {
        ok: false,
        kind: 'duplicate',
        matches: await leadsWithAccounts(db, [clean]),
      };
    throw error;
  }
  return { ok: true, changed: changes.length };
}

/** Removes one account; a lead keeps at least one. */
export async function removeAccount(
  db: D1Database,
  leadId: string,
  accountId: string,
  actor: LeadActor
): Promise<ChangeLead> {
  const detail = await getLead(db, leadId);
  if (!detail) return { ok: false, kind: 'not-found' };
  const current = detail.accounts.find((a) => a.id === accountId);
  if (!current) return { ok: false, kind: 'not-found' };
  if (detail.lead.status === 'do_not_contact')
    return { ok: false, kind: 'locked' };
  if (detail.accounts.length === 1)
    return {
      ok: false,
      kind: 'invalid',
      problems: [
        { field: 'link', problem: 'A lead keeps at least one account.' },
      ],
    };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = now();
  const next = detail.accounts.find((a) => a.id !== accountId)!;
  await db.batch([
    db
      .prepare('DELETE FROM lead_accounts WHERE id = ?1 AND lead_id = ?2')
      .bind(accountId, leadId),
    ...(current.isPrimary
      ? [
          db
            .prepare(
              'UPDATE lead_accounts SET is_primary = 1, updated_at = ?2 WHERE id = ?1'
            )
            .bind(next.id, at),
        ]
      : []),
    touch(db, leadId, at),
    event(db, leadId, actor, 'account_removed', {
      from: `${current.platform}:${current.handle}`,
    }),
  ]);
  return { ok: true, changed: 1 };
}

export type SetStatus =
  | { ok: true; status: LeadStatus }
  | { ok: false; kind: 'refused'; problem: string; allowed: LeadStatus[] }
  | { ok: false; kind: 'not-found' }
  /** Someone else moved the lead first: read it again. */
  | { ok: false; kind: 'changed' }
  | { ok: false; kind: 'limited' };

/**
 * Moves a lead to a new status (section 3 of the plan): only the moves
 * leads.ts allows for this actor, with a reason where one is needed and a
 * look-again date for on hold. Messaged sets the last-contacted time (B6).
 */
export async function setStatus(
  db: D1Database,
  id: string,
  input: {
    status: string;
    reason?: string | null;
    lookAgainOn?: string | null;
  },
  actor: LeadActor
): Promise<SetStatus> {
  const lead = await db
    .prepare('SELECT status, display_name AS name FROM leads WHERE id = ?1')
    .bind(id)
    .first<{ status: LeadStatus; name: string }>();
  if (!lead) return { ok: false, kind: 'not-found' };
  const allowed = allowedMoves(lead.status, actor);
  if (!isLeadStatus(input.status))
    return {
      ok: false,
      kind: 'refused',
      problem: 'Pick a status from the list.',
      allowed,
    };
  const to = input.status;
  const reason = cleanText(input.reason ?? null, true);
  if (reason && reason.length > LIMITS.reason)
    return {
      ok: false,
      kind: 'refused',
      problem: `Keep the reason under ${LIMITS.reason} characters.`,
      allowed,
    };
  const problem = moveProblem(lead.status, to, actor, reason);
  if (problem) return { ok: false, kind: 'refused', problem, allowed };
  let lookAgainOn: string | null = null;
  if (to === 'on_hold' && input.lookAgainOn) {
    lookAgainOn = cleanDate(input.lookAgainOn);
    if (!lookAgainOn)
      return {
        ok: false,
        kind: 'refused',
        problem: 'Pick a real date to look again.',
        allowed,
      };
  }
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = now();
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE leads SET status = ?3, status_reason = ?4, look_again_on = ?5,
         last_contacted_at = CASE WHEN ?3 = 'messaged' THEN ?6 ELSE last_contacted_at END,
         updated_at = ?6 WHERE id = ?1 AND status = ?2`
      )
      .bind(id, lead.status, to, reason, lookAgainOn, at),
    db
      .prepare(
        `INSERT INTO lead_events (id, lead_id, type, from_value, to_value,
         user_id, via, client_id, note)
         SELECT ?1, ?2, 'status', ?3, ?4, ?5, ?6, ?7, ?8
         WHERE changes() > 0`
      )
      .bind(
        crypto.randomUUID(),
        id,
        lead.status,
        to,
        actor.userId,
        actor.via,
        actor.via === 'agent' ? (actor.clientId ?? null) : null,
        clip(
          [reason, lookAgainOn ? `Look again on ${lookAgainOn}` : null]
            .filter(Boolean)
            .join(' · ') || null
        )
      ),
  ]);
  if (!update.meta.changes) return { ok: false, kind: 'changed' };
  await tellTeamLeadMoved({
    leadId: id,
    name: lead.name,
    from: lead.status,
    to,
    actor,
    note: reason,
  });
  return { ok: true, status: to };
}

/** The saved views of the table (plan section 6), each a reminder. */
export const LEAD_VIEWS = {
  'ready-not-messaged': 'Showcase ready, not messaged',
  'messaged-7-days': 'Messaged over 7 days ago, not claimed',
  'look-again': 'On hold, look-again date reached',
  'link-expired': 'Showcase open, share link ended',
} as const;
export type LeadView = keyof typeof LEAD_VIEWS;

export interface LeadFilter {
  q?: string;
  statuses?: LeadStatus[];
  platform?: LeadPlatform | null;
  niche?: string | null;
  language?: string | null;
  /** Created within this many days. */
  createdDays?: number | null;
  researchBatchId?: string | null;
  view?: LeadView | null;
  sort?: 'created' | 'updated' | 'followers' | 'name';
}

export interface LeadListRow extends Lead {
  /** The primary account (or the first). */
  primary: { platform: LeadPlatform; handle: string; url: string } | null;
  /** Every platform the lead has an account on. */
  platforms: LeadPlatform[];
  /** The largest follower count across its accounts. */
  followers: number | null;
  accountCount: number;
}

export interface LeadList {
  rows: LeadListRow[];
  total: number;
  page: number;
  pages: number;
  from: number;
  to: number;
}

/** A filter as SQL over `leads l`, and what goes in its places. */
function leadsWhere(filter: LeadFilter, at: Date) {
  const where: string[] = [];
  const args: unknown[] = [];
  const arg = (value: unknown) => {
    args.push(value);
    return `?${args.length}`;
  };
  const q = cleanText(filter.q ?? null)
    ?.slice(0, 100)
    .toLowerCase()
    .replace(/^@/, '');
  if (q) {
    const like = arg(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`(lower(l.display_name) LIKE ${like} ESCAPE '\\'
      OR lower(coalesce(l.niche, '')) LIKE ${like} ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM lead_accounts a WHERE a.lead_id = l.id
                 AND a.handle LIKE ${like} ESCAPE '\\'))`);
  }
  const statuses = (filter.statuses ?? []).filter(isLeadStatus);
  if (statuses.length)
    where.push(`l.status IN (${statuses.map((s) => arg(s)).join(',')})`);
  if (filter.platform && isLeadPlatform(filter.platform))
    where.push(
      `EXISTS (SELECT 1 FROM lead_accounts a WHERE a.lead_id = l.id AND a.platform = ${arg(filter.platform)})`
    );
  for (const key of ['niche', 'language'] as const) {
    const text = cleanText(filter[key] ?? null)?.toLowerCase();
    if (text) where.push(`lower(l.${key}) = ${arg(text)}`);
  }
  if (filter.createdDays && filter.createdDays > 0)
    where.push(
      `l.created_at >= ${arg(new Date(at.getTime() - filter.createdDays * 86_400_000).toISOString())}`
    );
  if (filter.researchBatchId)
    where.push(`l.research_batch_id = ${arg(filter.researchBatchId)}`);
  if (filter.view === 'ready-not-messaged')
    where.push(`l.status = 'showcase_ready'`);
  if (filter.view === 'messaged-7-days')
    where.push(
      `l.status IN ('messaged', 'replied') AND l.last_contacted_at <= ${arg(new Date(at.getTime() - 7 * 86_400_000).toISOString())}`
    );
  if (filter.view === 'look-again')
    where.push(
      `l.status = 'on_hold' AND l.look_again_on IS NOT NULL AND l.look_again_on <= ${arg(at.toISOString().slice(0, 10))}`
    );
  // A showcase still open whose share links have all ended: make a new
  // one before messaging again (phase 2, plan C7).
  if (filter.view === 'link-expired') {
    const now = arg(at.toISOString());
    where.push(
      `l.status IN ('showcase_ready', 'messaged', 'replied')
       AND EXISTS (SELECT 1 FROM sites s WHERE s.id = l.site_id
         AND s.showcase_for IS NOT NULL AND s.showcase_removed_at IS NULL
         AND (s.showcase_permanent = 1 OR s.showcase_ends_at > ${now}))
       AND EXISTS (SELECT 1 FROM showcase_links k WHERE k.site_id = l.site_id)
       AND NOT EXISTS (SELECT 1 FROM showcase_links k
         WHERE k.site_id = l.site_id AND k.ends_at > ${now})`
    );
  }
  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    args,
  };
}

/** The leads matching a filter, one page at a time, filtered in SQL. */
export async function listLeads(
  db: D1Database,
  filter: LeadFilter,
  page = 1,
  per = 25,
  at = new Date()
): Promise<LeadList> {
  const { whereSql, args } = leadsWhere(filter, at);
  const order =
    filter.sort === 'updated'
      ? 'l.updated_at DESC, l.id'
      : filter.sort === 'followers'
        ? 'followers IS NULL, followers DESC, l.id'
        : filter.sort === 'name'
          ? 'lower(l.display_name), l.id'
          : 'l.created_at DESC, l.id';
  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM leads l ${whereSql}`)
    .bind(...args)
    .first<{ n: number }>();
  const total = count?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / per));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const { results } = await db
    .prepare(
      `SELECT ${LEAD_COLUMNS.replace(/(^|,\s*)(\w+)/g, '$1l.$2')},
       (SELECT max(followers) FROM lead_accounts a WHERE a.lead_id = l.id) AS followers,
       (SELECT COUNT(*) FROM lead_accounts a WHERE a.lead_id = l.id) AS accountCount,
       (SELECT group_concat(platform) FROM (SELECT DISTINCT platform FROM lead_accounts a
          WHERE a.lead_id = l.id)) AS platformList,
       (SELECT platform || ' ' || handle || ' ' || url FROM lead_accounts a
          WHERE a.lead_id = l.id ORDER BY is_primary DESC, created_at LIMIT 1) AS primaryAccount
       FROM leads l ${whereSql} ORDER BY ${order}
       LIMIT ${per} OFFSET ${(current - 1) * per}`
    )
    .bind(...args)
    .all<
      Lead & {
        followers: number | null;
        accountCount: number;
        platformList: string | null;
        primaryAccount: string | null;
      }
    >();
  const rows = results.map(({ platformList, primaryAccount, ...row }) => {
    const [platform, handle, url] = (primaryAccount ?? '').split(' ');
    return {
      ...row,
      platforms: (platformList ?? '').split(',').filter(isLeadPlatform),
      primary:
        primaryAccount && isLeadPlatform(platform)
          ? { platform, handle, url }
          : null,
    };
  });
  const from = rows.length ? (current - 1) * per + 1 : 0;
  return {
    rows,
    total,
    page: current,
    pages,
    from,
    to: from ? from + rows.length - 1 : 0,
  };
}

/** How many leads each filter finds, for the counts on them, in one trip. */
export async function countLeads(
  db: D1Database,
  filters: readonly LeadFilter[],
  at = new Date()
): Promise<number[]> {
  const counts = await db.batch<{ n: number }>(
    filters.map((filter) => {
      const { whereSql, args } = leadsWhere(filter, at);
      return db
        .prepare(`SELECT COUNT(*) AS n FROM leads l ${whereSql}`)
        .bind(...args);
    })
  );
  return counts.map(({ results }) => results[0]?.n ?? 0);
}

/** How many leads have each status, for the strip on top of the table. */
export async function statusCounts(
  db: D1Database,
  createdDays?: number | null,
  at = new Date()
): Promise<Record<LeadStatus, number>> {
  const since =
    createdDays && createdDays > 0
      ? new Date(at.getTime() - createdDays * 86_400_000).toISOString()
      : null;
  const { results } = await db
    .prepare(
      `SELECT status, COUNT(*) AS n FROM leads
       WHERE ?1 IS NULL OR created_at >= ?1 GROUP BY status`
    )
    .bind(since)
    .all<{ status: LeadStatus; n: number }>();
  const counts = Object.fromEntries(
    Object.keys(STATUS_NAMES).map((s) => [s, 0])
  ) as Record<LeadStatus, number>;
  for (const row of results) counts[row.status] = row.n;
  return counts;
}

export interface ResearchBatch {
  id: string;
  brief: string;
  createdBy: string;
  createdVia: 'person' | 'agent';
  createdAt: string;
  /** New leads saved in this batch. */
  added: number;
  /** Leads the batch found that were already in the dashboard. */
  alreadyThere: number;
}

/** Saves a research brief and returns its id, to attach new leads to. */
export async function startBatch(
  db: D1Database,
  brief: string,
  actor: LeadActor
): Promise<
  | { ok: true; id: string }
  | { ok: false; problem: string }
  | { ok: false; kind: 'limited' }
> {
  const text = cleanText(brief, true);
  if (!text || text.length < 3)
    return { ok: false, problem: 'Write the brief in a few words.' };
  if (text.length > LIMITS.brief)
    return {
      ok: false,
      problem: `Keep the brief under ${LIMITS.brief} characters.`,
    };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO research_batches (id, brief, created_by, created_via)
       VALUES (?1, ?2, ?3, ?4)`
    )
    .bind(id, text, actor.userId, actor.via)
    .run();
  return { ok: true, id };
}

/** The latest research batches, with how many leads each found. */
export async function listBatches(
  db: D1Database,
  limit = 50
): Promise<ResearchBatch[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.brief, b.created_by AS createdBy, b.created_via AS createdVia,
       b.created_at AS createdAt,
       (SELECT COUNT(*) FROM leads l WHERE l.research_batch_id = b.id) AS added,
       (SELECT COUNT(DISTINCT e.lead_id) FROM lead_events e
        WHERE e.batch_id = b.id AND e.type = 'seen_again') AS alreadyThere
       FROM research_batches b ORDER BY b.created_at DESC LIMIT ?1`
    )
    .bind(Math.min(Math.max(1, limit), 200))
    .all<ResearchBatch>();
  return results;
}
