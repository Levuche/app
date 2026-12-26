/**
 * Agree to a new Seller terms or fee version for a page (#198): one
 * consents row for the page, never one per section (plan D4). Only a
 * person in the dashboard agrees: an AI agent is refused with 403 before
 * anything is read (plan D10), and no agent tool calls this.
 *
 * The creator agrees to what the sheet showed them: the version, its text
 * hash and the fee rule behind the "after" amounts. If any of those moved
 * since the sheet was drawn, nothing is recorded and they look again.
 *
 * The fee rule behind the amounts is kept in the terms archive first
 * (src/lib/text-archive.ts, #1550). The version's text needs no keeping
 * here: the sheet offers only versions the code lists, and the deploy that
 * lists one keeps its text before it goes out, or stops
 * (scripts/archive-legal.mjs).
 */
import { feeRuleEntry, type KeepTexts } from '../text-archive.ts';
import type { CreatorAgreement } from './decisions.ts';
import { personOnly, type RecordActor } from './records.ts';
import type { TermsChangeCard } from './terms-change.ts';

/** What the sheet's Agree form sends back: what it showed. */
export interface AgreeGiven {
  version: string;
  textHash: string;
  /** The fee rule hash behind the amounts shown; '' when none was. */
  feeRuleHash: string;
}

export type AgreeOutcome = 'terms-agreed' | 'terms-changed' | 'terms-failed';

/** How Agree is recorded: records.ts `recordConsent`, bound to the page. */
export type RecordAgreement = (given: {
  kind: CreatorAgreement;
  version: string;
  textHash: string;
  country: string | null;
  fee: { hash: string; rule: string } | null;
}) => Promise<string | null>;

/**
 * Records Agree when the card, worked out again now, is still what the
 * sheet showed. Throws AgentRefused (403) for an agent.
 */
export async function agreeToTerms({
  actor,
  card,
  given,
  country,
  record,
  keep,
}: {
  actor: RecordActor;
  /** The Home card worked out again on the server, or null. */
  card: () => Promise<TermsChangeCard | null>;
  given: AgreeGiven;
  country: string | null;
  record: RecordAgreement;
  /** Keeps the fee rule in the terms archive (keepTexts). */
  keep: KeepTexts;
}): Promise<AgreeOutcome> {
  personOnly(actor);
  const now = await card();
  if (
    !now ||
    !now.ready ||
    now.version !== given.version ||
    now.textHash !== given.textHash ||
    (now.fee?.hash ?? '') !== given.feeRuleHash
  )
    return 'terms-changed';
  if (
    now.fee &&
    !(await keep([feeRuleEntry({ hash: now.fee.hash, text: now.fee.rule })]))
  )
    return 'terms-failed';
  const id = await record({
    kind: 'seller-terms',
    version: now.version,
    textHash: now.textHash,
    country,
    fee: now.fee,
  });
  return id ? 'terms-agreed' : 'terms-failed';
}
