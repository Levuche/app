// Levuche's own markers on a page's address (#456, #458), read by the sites
// Worker's page stats (sites/src/stats.ts `viaOf`):
//   ?lv=self  on the app's own links to a creator's page, so their own
//             visits are shown apart and left out of their totals
//   ?lv=qr    in the QR codes Levuche draws, so a scan is told from a
//             typed visit
// Never on anything a creator copies or shares: the Copy buttons keep the
// plain address.

export const VIA_PARAM = 'lv';
export type VisitMark = 'self' | 'qr';

/** An address with Levuche's marker added (`https://` added if it has none). */
export function markedAddress(address: string, mark: VisitMark): string {
  const url = new URL(
    /^https?:\/\//i.test(address) ? address : `https://${address}`
  );
  url.searchParams.set(VIA_PARAM, mark);
  return url.href;
}

/** The app's link to a creator's own page: their visit, not a visitor's. */
export const ownVisitHref = (address: string) => markedAddress(address, 'self');
