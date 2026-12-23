import { isSafeHref, SiteLink, usePageLocale, usePageWords } from '@levuche/ui';
import { Fragment } from 'react';
import { checkoutLinks, type LegalLink } from '@/lib/legal';
import type { FormPrivacy } from '@/lib/policy-pins';
import { visitorWords } from '@/lib/visitor-words';

/*
 * The creator's own policies beside what asks visitors for something (#10),
 * in the creator's theme. Nothing shows when the creator has no such policy.
 * FormPrivacyNote goes right under a form section, contact form or
 * newsletter sign-up (pageBlocks' `privacy`), on the live page and the
 * private preview link; Levuche's own when the creator has none (#662). CheckoutTermsNote is for just above a buy button
 * (PackCheckout's `consent` slot sits there).
 */

const note = 'text-site-text-2 m-0 text-xs leading-normal';
const link = 'text-site-link underline underline-offset-2';

/** "the Terms and Refund policy", each one a link. */
function joined(links: LegalLink[]) {
  return links.map((one, i) => (
    <Fragment key={one.kind}>
      {i === 0 ? 'the ' : ' and '}
      <SiteLink href={one.href} className={link}>
        {one.label}
      </SiteLink>
    </Fragment>
  ));
}

/**
 * "How your details are used: Privacy policy", under a form. `privacy` is the
 * page's own (privacyPolicyLink): written on the page, or the creator's link.
 * In the page's language (#1335); a policy written here keeps its title.
 */
export function FormPrivacyNote({ privacy }: { privacy: FormPrivacy }) {
  const say = visitorWords(usePageLocale());
  const words = usePageWords('props');
  // No policy of the creator's own (#662): say who gets the answers, and
  // link Levuche's.
  if (privacy.levuche)
    return (
      <p data-legal-note="form" data-levuche-privacy className={note}>
        {say.formPrivacyLevuche}{' '}
        <SiteLink href={privacy.href} className={link}>
          {words.levuchePrivacy}
        </SiteLink>
      </p>
    );
  return (
    <p data-legal-note="form" className={note}>
      {say.formPrivacy}{' '}
      <SiteLink href={privacy.href} className={link}>
        {privacy.linked ? words.privacyPolicy : privacy.label}
      </SiteLink>
    </p>
  );
}

/** "By buying, you agree to the Terms and Refund policy.", above a buy button. */
export function CheckoutTermsNote({ legal }: { legal: unknown }) {
  const links = checkoutLinks(legal, isSafeHref);
  if (!links.length) return null;
  return (
    <p data-legal-note="checkout" className={note}>
      By buying, you agree to {joined(links)}.
    </p>
  );
}
