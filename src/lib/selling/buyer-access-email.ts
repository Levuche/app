// The email with a buyer's or a fan's one-time sign-in link (#381), sent by
// the sites Worker (sites/src/account.ts). Its HTML has the link as a real
// link: Buildbase sends sign-in mail as written and turns no bare address
// into one, and the address itself is long.
import { BUYER_ACCOUNT_WORDS } from '../selling-copy.ts';
import type { TextEmail } from '../transactional-email.ts';
import { LINK_MINUTES } from './buyer-access.ts';

const escaped = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** No merge tag from a creator's name: braces come apart. */
const noTags = (text: string) =>
  text.replace(/\{(?=\{)/g, '{ ').replace(/\}(?=\})/g, '} ');

export function buyerAccessEmail(given: {
  to: string;
  /** The page's name. */
  creator: string;
  link: string;
}): TextEmail {
  const { link } = given;
  const creator = noTags(given.creator);
  const words = BUYER_ACCOUNT_WORDS.email;
  const text = words.body(creator, link, LINK_MINUTES);
  const html = text
    .split('\n\n')
    .map(
      (part) =>
        `<p style="margin:0 0 16px">${
          part === link
            ? `<a href="${escaped(link)}" style="color:#1a4fd6;font-weight:600">${escaped(BUYER_ACCOUNT_WORDS.signIn)}</a>`
            : escaped(part)
        }</p>`
    )
    .join('');
  return {
    to: given.to,
    subject: words.subject(creator),
    text,
    html: `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:16px;line-height:1.5;color:#10182c;max-width:600px">${html}</div>`,
    signIn: true,
  };
}
