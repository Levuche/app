import { privacyUrl, termsUrl } from '@/lib/site';

const link = 'text-lv-link underline underline-offset-2';

/**
 * The Terms and Privacy line where a Levuche account is made (#661): under
 * Sign in, where signing in creates the account, and under a guest's email
 * step, where the guest becomes an account. The Terms say that creating an
 * account means agreeing to them, so the line has to be there, in plain
 * view, before the person goes on. The Terms set the minimum age at 18,
 * so the line says it too.
 */
export function AccountTermsNote({
  className = 'text-lv-text-2 text-app-small',
  linkClassName = link,
}: {
  /** Its colours and size, on a page in a creator's look. */
  className?: string;
  linkClassName?: string;
}) {
  return (
    <p data-legal-note="account" className={`${className} m-0`}>
      By continuing, you confirm you&apos;re 18 or over and agree to
      Levuche&apos;s{' '}
      <a href={termsUrl} className={linkClassName}>
        Terms
      </a>
      . Our{' '}
      <a href={privacyUrl} className={linkClassName}>
        Privacy policy
      </a>{' '}
      says how we use your details.
    </p>
  );
}
