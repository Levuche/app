'use client';

import { useSalesApi } from '@buildbase/sdk/react';
import { useRef, useState } from 'react';
import { useToast } from '@/components/app-ui/toast';
import { buttonClasses } from '@/lib/button';
import {
  keepsButton,
  receiptRefusal,
  receiptRefusalWords,
} from '@/lib/selling/order-receipt';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.ordersTable.sheet;
const hint = 'text-lv-text-2 text-app-small m-0';

/**
 * Send the receipt again (#1553), under the buyer's address in an order's
 * sheet: the owner and admins only (the sheet shows it with
 * `mayResendReceipt`). It goes from the browser as the person signed in
 * (`SalesApi.resendReceipt`), so Buildbase checks
 * `workspace:selling:manage` on each press and sends it only to the
 * address the order was bought with, once a minute and three times a day.
 * Each refusal is said in words (`receiptRefusalWords`); on a platform
 * without the route the line says it isn't available and the button goes.
 */
export function ResendReceipt({
  workspaceId,
  orderId,
}: {
  workspaceId: string;
  orderId: string;
}) {
  const sales = useSalesApi();
  const toast = useToast();
  // One press at a time, whatever the button's state says.
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [gone, setGone] = useState(false);

  const send = async () => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setSaid(null);
    try {
      const { sentTo } = await sales.resendReceipt(workspaceId, orderId);
      setSaid({ ok: true, text: WORDS.resentTo(sentTo) });
      toast.show(WORDS.resent_toast);
    } catch (err) {
      const refusal = receiptRefusal(err);
      if (!keepsButton(refusal)) setGone(true);
      setSaid({ ok: false, text: receiptRefusalWords(refusal) });
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2" data-order-receipt>
      {gone ? null : (
        <>
          <button
            type="button"
            onClick={() => void send()}
            disabled={sending}
            aria-busy={sending || undefined}
            className={buttonClasses('outline', undefined, 'sm')}
            data-order-receipt-send
          >
            {sending ? WORDS.resending : WORDS.resend}
          </button>
          <p className={hint}>{WORDS.resendLead}</p>
        </>
      )}
      {said ? (
        <p
          className="m-0 [overflow-wrap:anywhere]"
          role={said.ok ? 'status' : 'alert'}
          data-order-receipt-said={said.ok ? 'sent' : 'refused'}
        >
          {said.text}
        </p>
      ) : null}
    </div>
  );
}
