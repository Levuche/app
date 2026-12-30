import {
  NOT_SOLD_HERE,
  NOT_SOLD_HERE_WORDS,
  PRICE_CHANGED,
  PRICE_CHANGED_WORDS,
  whyNoCheckout,
  whyNotForSale,
} from '@/lib/billing';
import { sellingRefusalWords } from '@/lib/selling/gates';

/** What the last action did, from ?done= (set by ./actions.ts). */
export function outcome(
  done: string | undefined,
  {
    offline,
    paid,
    why,
  }: { offline: boolean; paid: boolean; why: string | undefined }
) {
  const [kind, number] = done?.split(/-(?=\d+$)/) ?? [];
  if (done === 'paid')
    return paid
      ? 'Thanks, your page is bought. Publish it whenever you’re ready.'
      : 'Thanks. Your payment is still being confirmed, so reload this page in a moment.';
  if (done === 'already-paid')
    return 'This page is already bought, so nothing was charged. Publish it whenever you’re ready.';
  if (done === 'unknown')
    return 'We couldn’t check whether this page is bought, so nothing was charged. Reload in a moment.';
  if (done === 'not-paid')
    return 'You didn’t finish paying, so nothing was charged.';
  if (done === 'needs-buying')
    return 'Buy your page first, then it can go live.';
  if (done === 'needs-pages')
    return 'This site has several pages. Buy them once, then they can go live together.';
  // Put back online, with several pages in the version that would come back.
  if (done === 'online-needs-pages')
    return 'Your site is still offline: its last published version has several pages, and those aren’t bought. Buy several pages, or publish your draft with Home alone. Then put it back online.';
  if (done === 'not-for-sale') return whyNotForSale(null);
  if (done === NOT_SOLD_HERE) return NOT_SOLD_HERE_WORDS;
  if (done === PRICE_CHANGED) return PRICE_CHANGED_WORDS;
  if (done === 'not-allowed')
    return 'Only admins of this page can buy it. Ask one of them.';
  if (done === 'not-bought') return whyNoCheckout(why);
  if (kind === 'published')
    return offline
      ? `Version ${number} is ready. Your page is taken down, so visitors see it once you put it back.`
      : `Version ${number} is live.`;
  // A picture from another site couldn't be copied, so it's left out.
  if (kind === 'published-left-out')
    return `Version ${number} is live. A picture from another site couldn’t be copied, so the live page leaves it out: upload it instead.`;
  if (kind === 'live') return `Version ${number} is live again.`;
  if (done === 'claimed')
    return 'This page is yours now. Change anything you like, then publish it.';
  // A guest's page, brought into the account they signed in with (#1112).
  if (done === 'moved')
    return 'Your page is in your account now. Buy it here when you’re ready.';
  if (done === 'showcase')
    return 'This page is a showcase: it stays unpublished, with no preview link, until the creator claims it. The Levuche team shares it from Showcase pages.';
  if (done === 'preview-on') return 'Your preview link is ready to send.';
  if (done === 'preview-off') return 'Your preview link has ended.';
  if (done === 'agent-changed')
    return 'An AI assistant changed your draft after you opened this page, so nothing was published. Look over its changes below, then publish.';
  // The selling checks (#192) held the publish back.
  const selling = sellingRefusalWords(done);
  if (selling) return selling;
  if (done === 'not-published')
    return 'That didn’t publish. Reload the page and try again.';
  // Rollback runs the publish checks over the version first.
  if (done === 'rollback-held')
    return 'That version didn’t go live: it has sections that need a fix first. Publish your draft instead.';
  if (done === 'rollback-cant-check')
    return 'We couldn’t check that version just now, so it didn’t go live. Try again in a moment.';
  if (done === 'not-changed')
    return 'That version didn’t go live. Reload the page and try again.';
  // Discard changes (#1061).
  if (done === 'discarded')
    return 'Your changes are discarded. Your draft is the live version again.';
  // One line of What changed (#1062).
  if (done === 'discarded-part')
    return 'That change is discarded. The rest of your draft is as it was.';
  if (done === 'discard-part-nothing')
    return 'That part already is as visitors see it, so nothing was discarded.';
  if (done === 'put-back') return 'Your changes are back in your draft.';
  if (done === 'discard-changed')
    return 'Your draft changed after you opened this page, so nothing was discarded. Look at what it holds now, then discard.';
  if (done === 'discard-busy')
    return 'Your draft was being changed just then, so nothing was discarded. Try again in a moment.';
  if (done === 'discard-nothing')
    return 'There was nothing to discard: your draft already is the live version.';
  if (done === 'not-put-back')
    return 'Your draft has changed since you discarded, so those changes can’t be put back.';
  if (done === 'policy-removed') return 'The policy is removed.';
  return null;
}
