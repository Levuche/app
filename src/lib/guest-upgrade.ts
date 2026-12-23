// A guest adding their email before they pay (#1111): the words the Buy
// sheet shows at each step, and Buildbase's refusals in plain words. Shared
// by the browser form and its tests; nothing here talks to Buildbase.

/** The email step's words (#1111). No password is asked for. */
export const EMAIL_STEP_WORDS = {
  title: 'Where should we send your receipt and sign-in?',
  body: 'We’ll email you a 6-digit code. Your page stays as it is.',
  emailLabel: 'Email',
  send: 'Send code',
  sending: 'Sending…',
  codeTitle: 'Enter the code we emailed you',
  codeLabel: '6-digit code',
  confirm: 'Continue to payment',
  confirming: 'Checking…',
  resend: 'Send again',
  otherEmail: 'Use another email',
  /** Save my page on a page that isn't ready to buy yet (#1260). */
  saveTitle: 'Where should we send your sign-in?',
  saveConfirm: 'Save my page',
  saved: 'Your page is saved to your email. You can buy it now or later.',
  keep: 'Sign in and keep this page',
  keeping: 'Taking you to sign in…',
} as const;

/** What a refusal looks like, as the SDK hands it on (GuestUpgradeFailure). */
export interface UpgradeRefusal {
  code?: string;
  unreachable?: true;
}

/** The refusal that hands over to signing in with the existing account (#1112). */
export const EMAIL_TAKEN = 'email_unavailable';

/**
 * Buildbase's refusal, as the person should read it. Our own words, never
 * the server's sentence, so each case reads the same in every language
 * setting and never names an account that isn't theirs. `waitSeconds` is
 * the countdown the SDK keeps after a `cooldown`.
 */
export function upgradeRefusalLine(
  refusal: UpgradeRefusal | null | undefined,
  waitSeconds = 0
): string {
  if (!refusal) return '';
  if (refusal.unreachable)
    return 'We couldn’t reach our sign-in service. Check your connection and try again.';
  switch (refusal.code) {
    case EMAIL_TAKEN:
      // The step offers "Sign in and keep this page" beside it (#1112).
      return 'You already have a Levuche account with this email. Sign in and we’ll bring this page with you.';
    case 'disposable_email':
      return 'Please use an email you’ll keep. Throwaway addresses can’t get your receipt.';
    case 'cooldown':
      return waitSeconds > 0
        ? `Please wait ${waitSeconds} seconds, then ask for another code.`
        : 'Please wait a moment, then ask for another code.';
    case 'invalid_code':
      return 'That code isn’t right. Check the newest email from us and try again.';
    case 'code_expired':
      return 'That code has expired. Send a new one.';
    case 'signup_restricted':
    case 'waitlist_required':
    case 'signup_closed':
      return 'New accounts aren’t open just now, so this page can’t be bought yet.';
    case 'not_a_guest':
      return 'Your account already has an email. Reload the page to go on.';
    default:
      return 'That didn’t work. Please try again in a moment.';
  }
}

/** How long Send again waits after a code goes out (#1111). */
export const RESEND_AFTER_SECONDS = 30;

/** Digits only, at most six: what someone typed or pasted into the code box. */
export function codeDigits(typed: string): string {
  return typed.replace(/\D/g, '').slice(0, 6);
}

/** The outcome of a guest's buy: they give an email first. */
export const EMAIL_NEEDED = 'email-needed';

/**
 * Whether a buy stops for an email (#1111): always for a guest, whatever
 * the browser sent, so the receipt, the sign-in and the page have an
 * address. `guest` is Buildbase's profile for this request (getSite).
 */
export function buyNeedsEmail(access: { guest: boolean }): boolean {
  return access.guest === true;
}

/**
 * Whether confirming an agent's request stops for an email (#1108): a
 * buy (the `billing` group) confirmed by a guest goes to the email step
 * first, as the Buy button does, so no checkout opens without an address.
 * So does anything about the team (`team`, #1273): a guest invites nobody.
 */
export function agentRequestNeedsEmail(
  group: string | null | undefined,
  access: { guest: boolean }
): boolean {
  return (group === 'billing' || group === 'team') && buyNeedsEmail(access);
}
