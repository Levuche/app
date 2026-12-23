/**
 * The Seller terms as Start selling shows them (#187), and the check that
 * makes Agree record the hash of the text actually shown.
 *
 * The text is levuche.com's: the Buildbase doc `legal/seller-terms`
 * (Content, Docs, folder `legal`), with its version and effective date in
 * a front matter block at the top, read here with the org API token, as
 * levuche.com reads it (website src/lib/legal-doc.ts). Its hash is worked
 * out the same way: the body without the block, `\r\n` made `\n`,
 * trimmed, UTF-8, SHA-256, lower-case hex.
 *
 * What the doc says must be the version in effect (SELLER_TERMS_VERSIONS,
 * decisions.ts) with that version's text hash. Anything else fails closed:
 * nothing is shown to agree to and nothing is recorded. A known version
 * whose text differs from its published hash also tells staff (plan
 * section 7), because someone changed the terms under a version people
 * already agreed to.
 *
 * Plain functions with no Next.js in them (unit test:
 * seller-terms-text.test.ts).
 */
import { type AgreementVersion, versionInEffect } from './current.ts';
import { CREATOR_AGREEMENTS } from './decisions.ts';

/** Where the doc is kept in Buildbase's Docs: `legal/<slug>`. */
export const SELLER_TERMS_DOC_PATH = `legal/${CREATOR_AGREEMENTS['seller-terms'].docSlug}`;

/** How long the read may take before Start selling gives up. */
const TIMEOUT_MS = 5000;

const FRONT_MATTER =
  /^﻿?[ \t]*---[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*---[ \t]*(?:\r?\n|$)/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function unquote(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  return quoted ? quoted[2].trim() : trimmed;
}

/** A legal doc's version (null without a usable one) and its body. */
export function readLegalDoc(markdown: string): {
  version: string | null;
  body: string;
} {
  const match = FRONT_MATTER.exec(markdown);
  if (!match) return { version: null, body: markdown };
  const fields = new Map<string, string>();
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^\s*([A-Za-z_-]+)\s*:\s*(.*)$/.exec(line);
    if (pair) fields.set(pair[1].toLowerCase(), unquote(pair[2]));
  }
  const version = fields.get('version') ?? '';
  return {
    version: VERSION.test(version) ? version : null,
    body: markdown.slice(match[0].length),
  };
}

/** The text that is hashed, and shown: line ends made `\n`, ends trimmed. */
export const legalHashInput = (body: string) =>
  body.replace(/\r\n?/g, '\n').trim();

/** SHA-256 of a legal doc's body, lower-case hex, as levuche.com works it. */
export async function legalTextHash(body: string): Promise<string> {
  const bytes = new TextEncoder().encode(legalHashInput(body));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/** The doc read failed: Start selling shows nothing to agree to. */
export class TermsUnreadable extends Error {
  constructor(status: number | string) {
    super(`Buildbase did not answer the Seller terms (${status})`);
    this.name = 'TermsUnreadable';
  }
}

/**
 * Reads the Seller terms doc's Markdown from Buildbase (`GET
 * /api/docs/path`, needs `docs:read` on the org API token), never cached,
 * so what's shown is what's published now. Null when it isn't published;
 * throws TermsUnreadable on any other failure.
 */
export function sellerTermsDoc({
  serverUrl,
  token,
  path = SELLER_TERMS_DOC_PATH,
  fetchFn = fetch,
}: {
  serverUrl: string;
  token: string | undefined;
  /** Another legal doc, as the fans' terms (affiliate-terms.ts). */
  path?: string;
  fetchFn?: typeof fetch;
}): () => Promise<string | null> {
  return async () => {
    if (!token?.includes(':')) throw new TermsUnreadable('no token');
    const url = new URL(`${serverUrl.replace(/\/+$/, '')}/api/docs/path`);
    url.searchParams.set('path', path);
    const answer = await fetchFn(url, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (answer.status === 404) return null;
    if (!answer.ok) throw new TermsUnreadable(answer.status);
    const body: unknown = await answer.json().catch(() => null);
    // Buildbase answers the doc, or `{ success, data }` around it.
    const doc =
      isRecord(body) && 'success' in body && 'data' in body ? body.data : body;
    if (doc === null) return null;
    if (!isRecord(doc)) throw new TermsUnreadable('shape');
    if (doc.published === false || doc.archived === true) return null;
    if (typeof doc.content !== 'string') throw new TermsUnreadable('shape');
    return doc.content;
  };
}

/** The Seller terms as Start selling may show them, or why not. */
export type ShownTerms =
  /** The version in effect, with its published text: Agree can record it. */
  | { state: 'ready'; version: string; textHash: string; body: string }
  | {
      state:
        /** No doc published, or no version in effect yet. */
        | 'missing'
        /** The doc names no version, or one that isn't published. */
        | 'unknown-version'
        /** A known version, but not the one in effect now. */
        | 'not-in-effect'
        /** A known version whose text isn't its published text: tell staff. */
        | 'text-changed';
      /** What the doc says, when it says a version. */
      version: string | null;
      /** The hash of the doc's text, when there is one. */
      textHash: string | null;
    };

/**
 * The doc's Markdown checked against the versions published: `ready` only
 * when it is the version in effect at `now`, with that version's text.
 */
export async function shownTerms(
  markdown: string | null,
  versions: readonly AgreementVersion[],
  now: Date = new Date()
): Promise<ShownTerms> {
  const inEffect = versionInEffect(versions, now);
  if (markdown === null || !inEffect)
    return { state: 'missing', version: null, textHash: null };
  const { version, body } = readLegalDoc(markdown);
  const textHash = await legalTextHash(body);
  const known = versions.find((one) => one.version === version);
  if (!version || !known)
    return { state: 'unknown-version', version, textHash };
  if (known.textHash !== textHash)
    return { state: 'text-changed', version, textHash };
  if (known.version !== inEffect.version)
    return { state: 'not-in-effect', version, textHash };
  return { state: 'ready', version, textHash, body: legalHashInput(body) };
}

/** The staff email for terms whose text changed under a known version. */
export function termsChangedAlert(
  terms: { version: string | null; textHash: string | null },
  appUrl: string
) {
  return {
    subject: 'Seller terms text changed under a published version',
    text: [
      `The Seller terms published at ${SELLER_TERMS_DOC_PATH} say version ${terms.version ?? 'none'}, but their text hash (${terms.textHash ?? 'none'}) isn't that version's published hash.`,
      'Start selling shows no terms to agree to until they match, so no page can start selling.',
      `Publish the version's own text again, or publish the change as a new version. Staff screen: ${appUrl}/staff`,
    ].join('\n\n'),
  };
}
