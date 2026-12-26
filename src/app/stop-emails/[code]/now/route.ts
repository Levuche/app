import { stopEmails } from '@/lib/selling/buyer-email-store';
import { oneClickStop } from '@/lib/selling/buyer-emails';
import { sellingDb } from '@/lib/selling/db';
import { databases } from '@/lib/sites';

type Context = { params: Promise<{ code: string }> };

/**
 * Where a mailbox's own unsubscribe button posts (RFC 8058, #279): no
 * account and no question, since the buyer already pressed it there. The
 * code is all it takes, and all it can do is stop that page's emails to
 * them. It works with every switch off, as the link in the email does.
 */
export async function POST(request: Request, { params }: Context) {
  const { code } = await params;
  return oneClickStop(request, async () =>
    stopEmails(sellingDb(await databases()), code)
  );
}

/** Someone who opens it reads the page that asks first. */
export async function GET(request: Request, { params }: Context) {
  const { code } = await params;
  return Response.redirect(
    new URL(`/stop-emails/${encodeURIComponent(code)}`, request.url),
    303
  );
}
