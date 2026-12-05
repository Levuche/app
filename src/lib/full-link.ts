/**
 * An address typed without its start, like "example.com/cakes" or
 * "www.shop.in", with https:// put in front, so the link works and the
 * section shows. Anything else (a full link, mailto:, tel:, /about, #top,
 * or text that isn't a web address) comes back as it was.
 */
export function fullLink(value: string): string {
  const typed = value.trim();
  if (!typed || /\s/.test(typed)) return value;
  // Already has a start (https:, mailto:, tel:), or is a path on the page.
  if (/^[a-z][a-z0-9+.-]*:/i.test(typed) || /^[/#?.]/.test(typed)) {
    return value;
  }
  // A web address: a name with a dot and an ending of letters, then maybe a
  // port, path, query or anchor.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(typed)) {
    return value;
  }
  return `https://${typed}`;
}

// An email address with no start: "name@mail.com".
const EMAIL = /^[^\s@/:?#]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
// A phone number as people write it: "+91 98765 43210", "(555) 123-4567".
const PHONE = /^\+?[\d\s().-]+$/;

/**
 * An email address or phone number typed into a link field, as the
 * mailto: or tel: link it means (#286), so the button writes or calls
 * rather than opening a web page. Anything else comes back as it was.
 */
export function contactLink(value: string): string {
  const typed = value.trim();
  if (EMAIL.test(typed)) return `mailto:${typed}`;
  if (PHONE.test(typed)) {
    const digits = typed.replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15)
      return `tel:${typed.startsWith('+') ? '+' : ''}${digits}`;
  }
  return value;
}

/**
 * The "name@host" a web link starts with, like "https://name@mail.com",
 * or ''. Browsers take the name as a login and open the host's home page,
 * so the link never reaches the email address it looks like (#286).
 */
export function linkLogin(value: string): string {
  const typed = value.trim();
  if (!/^https?:\/\//i.test(typed)) return '';
  try {
    const url = new URL(typed);
    return url.username
      ? `${decodeURIComponent(url.username)}@${url.hostname}`
      : '';
  } catch {
    return '';
  }
}

/**
 * What to do with a link that won't work as typed but means an email
 * address or a phone number, as a sentence about `subject` ("That", or the
 * link in quotes), or null when it doesn't look like one. Never "start it
 * with https://" for an email (#286).
 */
export function contactAdvice(value: string, subject = 'That'): string | null {
  const typed = value.trim();
  const contact = contactLink(typed);
  if (contact.startsWith('mailto:'))
    return `${subject} looks like an email address. Use ${contact}.`;
  if (contact.startsWith('tel:'))
    return `${subject} looks like a phone number. Use ${contact}.`;
  const login = linkLogin(typed);
  if (login)
    return `${subject} opens ${login.split('@')[1]}, not the email address ${login}. Use mailto:${login}.`;
  if (typed.includes('@') && !typed.includes('/') && !/^mailto:/i.test(typed))
    return `${subject} looks like an email address. Put mailto: in front of it.`;
  return null;
}
