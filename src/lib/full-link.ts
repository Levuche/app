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
