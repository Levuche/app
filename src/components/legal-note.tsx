import { isSafeHref, SiteLink } from '@levuche/ui';
import { Fragment } from 'react';
import { checkoutLinks, formLinks, type LegalLink } from '@/lib/legal';

/*
 * The creator's own policies beside what asks visitors for something (#10),
 * in the creator's theme. Nothing shows when the creator hasn't linked the
 * policy. The editor offers no form, newsletter or shop block yet
 * (EDITOR_BLOCKS), and live pages run no forms (docs/SITES.md): when one
 * comes, FormPrivacyNote goes right under its form, and CheckoutTermsNote
 * just above its buy button (PackCheckout's `consent` slot sits there).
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

/** "How your details are used: Privacy policy", beside a form. */
export function FormPrivacyNote({ legal }: { legal: unknown }) {
  const [privacy] = formLinks(legal, isSafeHref);
  if (!privacy) return null;
  return (
    <p data-legal-note="form" className={note}>
      How your details are used:{' '}
      <SiteLink href={privacy.href} className={link}>
        {privacy.label}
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
