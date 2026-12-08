/**
 * Agree and continue on Start selling (#187): the signed-in person, ticking
 * the one box, agrees to the Seller terms for the whole page. One consents
 * row is written, with the version and the hash of the text the page
 * showed, and the fee rule behind the worked example; the person becomes
 * the page's account holder for selling (holder.ts).
 *
 * Nothing is trusted from the form but the tick: Start selling is worked
 * out again on the server, and the version, text hash and fee rule hash
 * the page showed must still be what it would show now. If the terms'
 * text no longer matches its version's published hash, nothing can be
 * agreed (seller-terms-text.ts), and staff were told when the page loaded.
 * Only a person in the dashboard agrees: an AI agent is refused with 403
 * before anything is read (personOnly), and no agent tool calls this.
 */
import type { RecordAgreement } from './agree.ts';
import { personOnly, type RecordActor } from './records.ts';
import type { StartSelling } from './start-selling.ts';

/** What the page's form sends back: the tick and what it showed. */
export interface StartAgreeGiven {
  ticked: boolean;
  version: string;
  textHash: string;
  /** The fee rule hash shown with the terms. */
  feeRuleHash: string;
}

export type StartAgreeOutcome = 'agreed' | 'changed' | 'unticked' | 'failed';

export async function agreeOnStartSelling({
  actor,
  given,
  load,
  country,
  record,
  holder,
}: {
  actor: RecordActor;
  given: StartAgreeGiven;
  /** Start selling worked out again now, or null when it can't be. */
  load: () => Promise<StartSelling | null>;
  country: string | null;
  record: RecordAgreement;
  /** Records the person as the page's holder (holder.ts recordHolder). */
  holder: () => Promise<unknown>;
}): Promise<StartAgreeOutcome> {
  personOnly(actor);
  if (!given.ticked) return 'unticked';
  const now = await load();
  if (!now || !now.open || !now.facts.paid) return 'changed';
  // Pressed twice: the first press already agreed, so nothing more.
  if (now.facts.termsAgreed) return 'agreed';
  // The fee shown with the terms couldn't be read: nothing was agreed to.
  if (!now.fee) return 'failed';
  const terms = now.terms;
  if (
    terms?.state !== 'ready' ||
    terms.version !== given.version ||
    terms.textHash !== given.textHash ||
    now.fee.hash !== given.feeRuleHash
  )
    return 'changed';
  const id = await record({
    kind: 'seller-terms',
    version: terms.version,
    textHash: terms.textHash,
    country,
    fee: { hash: now.fee.hash, rule: now.fee.text },
  });
  if (!id) return 'failed';
  await holder();
  return 'agreed';
}
