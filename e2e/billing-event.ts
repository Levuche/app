import { createHmac, randomUUID } from 'node:crypto';

/** BUILDBASE_WEBHOOK_SECRET in e2e/e2e.env, made up. */
const SECRET = 'e2e-webhook-secret-not-a-real-one';

/** One of Buildbase's billing events (#282), signed as it signs them. */
export function signedEvent(event: string, data: Record<string, unknown>) {
  const id = `evt_e2e${randomUUID().replaceAll('-', '')}`;
  const body = JSON.stringify({
    id,
    event,
    timestamp: Math.floor(Date.now() / 1000),
    data,
  });
  const at = String(Math.floor(Date.now() / 1000));
  return {
    id,
    body,
    headers: {
      'content-type': 'application/json',
      'x-buildbase-event': event,
      'x-buildbase-event-id': id,
      'x-buildbase-timestamp': at,
      'x-buildbase-signature': `sha256=${createHmac('sha256', SECRET)
        .update(`${at}.${body}`)
        .digest('hex')}`,
    },
  };
}
