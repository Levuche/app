import { Sentence } from '@/components/app-words';
import { type Say, sayFrom } from '@/lib/app-words/say';
import { privacyUrl, termsUrl } from '@/lib/site';

const ACCOUNT_TERMS =
  "By continuing, you confirm you're 18 or over and agree to Levuche's {terms}. Our {privacy} says how we use your details.";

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
  say = sayFrom(null),
}: {
  /** Its colours and size, on a page in a creator's look. */
  className?: string;
  linkClassName?: string;
  /** The app's words in the person's language; English without it. */
  say?: Say;
}) {
  return (
    <p data-legal-note="account" className={`${className} m-0`}>
      <Sentence
        text={say(ACCOUNT_TERMS)}
        slots={{
          terms: (
            <a href={termsUrl} className={linkClassName}>
              {say('Terms')}
            </a>
          ),
          privacy: (
            <a href={privacyUrl} className={linkClassName}>
              {say('Privacy policy')}
            </a>
          ),
        }}
      />
    </p>
  );
}
