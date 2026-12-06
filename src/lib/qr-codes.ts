// QR codes the app draws for a creator to save (#30, #458, #462), drawn on
// the server with @levuche/ui's encoder so the page sends none to the
// browser. Each carries Levuche's `?lv=qr` marker, so a scan is told from
// a typed visit in page stats; its title (what a screen reader and the
// saved file say) is the plain address.
import { qrEncode, qrSvg } from '@levuche/ui';
import { markedAddress } from './visit-marks.ts';

/** What the code holds: the address with `?lv=qr`. */
export const qrTarget = (address: string) => markedAddress(address, 'qr');

/** The QR code for an address, as an SVG data address to show and save. */
export function qrDataAddress(address: string): string {
  const svg = qrSvg(qrEncode(qrTarget(address)), { title: address });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
