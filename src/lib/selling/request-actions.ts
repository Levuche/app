/**
 * What the owner or an admin does with a request (#395): start it, deliver
 * it, replace its file once, charge the rest of a deposit, or turn it down
 * with a full refund. The route `/api/sites/[workspaceId]/requests/
 * [orderId]` passes each POST here once it has the page and who is asking.
 *
 * In this order: an AI agent is refused (S13), then a form another site
 * sent, then anyone who can't change what's on sale (`sell`), then a request
 * that isn't this page's. The order is read from Buildbase every time, so a
 * press on an old screen never acts on what it no longer says. Buildbase is
 * asked first and Levuche's own row is written after: a press that stopped
 * between the two can be made again.
 *
 * Nothing here logs an answer, a note, an address or a token.
 */
import type { FileBucket } from '../files.ts';
import { megabytes } from '../pictures.ts';
import { readBodyUpTo } from '../read-body.ts';
import { refuseCrossSiteFormPost } from '../same-origin.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import {
  DELIVERY_KINDS,
  DELIVERY_MAX_BYTES,
  deliveryNameOf,
} from './delivery-file.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { refuseAgentRequest } from './person-only.ts';
import { type MailSettings, tellBuyer, tellCreator } from './service-mails.ts';
import { serviceOrderStore } from './service-orders.ts';
import {
  type DeliveredFile,
  dueAt,
  isHeld,
  SERVICE_NOTE_MAX,
  serviceFileKey,
  type ServiceOrder,
} from './service-progress.ts';
import {
  chargeRest,
  markLine,
  readWork,
  refundAll,
  type ServiceSale,
  type WorkConfig,
  type WorkRefusal,
} from './service-work.ts';

const WORDS = CREATOR_SELLING_WORDS.requests;
const PROBLEMS = WORDS.problems;

export const REQUEST_ACTIONS = [
  'start',
  'deliver',
  'replace',
  'charge',
  'decline',
] as const;
export type RequestAction = (typeof REQUEST_ACTIONS)[number];

/** A form with one file: the file, and room for the words around it. */
const FORM_BYTES = DELIVERY_MAX_BYTES + 64 * 1024;

const answer = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const problem = (status: number, error: string, message: string) =>
  answer(status, { error, message });

const REFUSED: Record<WorkRefusal, [number, string]> = {
  gone: [404, PROBLEMS.gone],
  'not-allowed': [403, PROBLEMS['not-allowed']],
  refused: [409, PROBLEMS.refused],
  unavailable: [503, PROBLEMS.unavailable],
};
const refusedAnswer = (why: WorkRefusal) =>
  problem(REFUSED[why][0], why, REFUSED[why][1]);

export interface RequestActionInput {
  request: Request;
  /** Whether the person asking may change what's on sale (`sell`). */
  allowed: boolean;
  siteId: string;
  orderId: string;
  env: SellingEnv;
  bucket: () => Promise<FileBucket>;
  work: WorkConfig;
  mail: MailSettings;
  /** Work to finish after the answer: the emails. */
  later: (work: () => Promise<unknown>) => void;
  now?: Date;
}

/** Line breaks kept, other control characters not; null when empty. */
function noteOf(form: FormData): string | null | 'too-long' {
  const given = form.get('note');
  if (typeof given !== 'string') return null;
  const note = given
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim();
  if (note.length > SERVICE_NOTE_MAX) return 'too-long';
  return note || null;
}

/** An https link with no sign-in in it, or null; `bad` for anything else. */
function linkOf(form: FormData): string | null | 'bad' {
  const given = form.get('link');
  if (typeof given !== 'string' || !given.trim()) return null;
  const url = URL.parse(given.trim());
  return url &&
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    url.href.length <= 2000
    ? url.href
    : 'bad';
}

/** The file in the form; null for none, or the answer that refuses it. */
async function fileOf(
  form: FormData
): Promise<
  { name: string; type: string; bytes: Uint8Array } | null | Response
> {
  const given = form.get('file');
  // A file box left empty sends a file with no name and no bytes.
  if (!given || typeof given === 'string' || (!given.name && !given.size))
    return null;
  const named = deliveryNameOf(given.name);
  if (!named)
    return problem(422, 'bad-file', PROBLEMS['bad-file'](DELIVERY_KINDS));
  if (!given.size) return problem(422, 'empty-file', PROBLEMS['empty-file']);
  if (given.size > DELIVERY_MAX_BYTES) return tooBig();
  return { ...named, bytes: new Uint8Array(await given.arrayBuffer()) };
}
const tooBig = () =>
  problem(413, 'big-file', PROBLEMS['big-file'](megabytes(DELIVERY_MAX_BYTES)));

/** Puts a file in the bucket and gives its row; the caller keeps or drops it. */
async function putFile(
  bucket: FileBucket,
  file: { name: string; type: string; bytes: Uint8Array }
): Promise<DeliveredFile> {
  const id = crypto.randomUUID();
  await bucket.put(serviceFileKey(id), file.bytes, {
    httpMetadata: { contentType: 'application/octet-stream' },
  });
  return {
    id,
    name: file.name,
    type: file.type,
    bytes: file.bytes.byteLength,
  };
}

/**
 * The kept order, its delivery time started when Buildbase says it's paid
 * and nothing had noticed yet (a creator quicker than the webhook).
 */
export async function noticePaid(
  env: SellingEnv,
  order: ServiceOrder,
  sale: Pick<ServiceSale, 'detail' | 'paidAt'>,
  now = new Date()
): Promise<{ order: ServiceOrder; fresh: boolean }> {
  if (order.paidAt || !isHeld(sale.detail.standing))
    return { order, fresh: false };
  const at = new Date(sale.paidAt ?? now);
  const fresh = await serviceOrderStore(sellingDb(env)).paid(order, at);
  return {
    order: {
      ...order,
      paidAt: at.toISOString(),
      dueAt: dueAt(at, order.deliveryDays).toISOString(),
    },
    fresh,
  };
}

export async function handleRequestAction(
  input: RequestActionInput
): Promise<Response> {
  const { request, siteId, orderId, env, work, now = new Date() } = input;
  const agent = refuseAgentRequest(request);
  if (agent) return agent;
  // A form with a file, so the check for forms: the SDK's takes only JSON.
  const elsewhere = refuseCrossSiteFormPost(request);
  if (elsewhere) return elsewhere;
  if (!input.allowed) return refusedAnswer('not-allowed');

  const sent = await readBodyUpTo(request, FORM_BYTES);
  if (!sent) return tooBig();
  const form = await new Response(sent as BodyInit, {
    headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' },
  })
    .formData()
    .catch(() => null);
  const action = REQUEST_ACTIONS.find((one) => one === form?.get('action'));
  if (!form || !action) return refusedAnswer('refused');
  const note = noteOf(form);
  if (note === 'too-long')
    return problem(422, 'note-long', PROBLEMS['note-long']);

  // This page's own order: another page's id reads as none.
  const store = serviceOrderStore(sellingDb(env));
  const kept = await store.read(siteId, orderId);
  if (!kept) return refusedAnswer('gone');
  const read = await readWork(work, orderId);
  if ('refused' in read) return refusedAnswer(read.refused);
  const { sale } = read;
  if (!isHeld(sale.detail.standing)) {
    if (sale.detail.standing === 'refunded') await store.refunded(orderId, now);
    // Everything is back already: a second press of a refund that worked.
    if (action !== 'decline' || sale.detail.standing !== 'refunded')
      return problem(409, 'changed', PROBLEMS.changed);
  }
  const { order, fresh } = await noticePaid(env, kept, sale, now);
  if (fresh)
    input.later(() => tellCreator(env, input.mail, siteId, order, 'new'));
  const buyer = { email: sale.detail.buyer.email, seller: sale.seller };
  // A deposit gets no receipt yet: its buyer needs their page's address.
  if (fresh && sale.detail.standing === 'part-paid')
    input.later(() =>
      tellBuyer(env, input.mail, siteId, order, buyer, { kind: 'requested' })
    );

  switch (action) {
    case 'start': {
      if (order.startedAt || order.deliveredAt)
        return problem(409, 'changed', PROBLEMS.changed);
      const marked = await markLine(work, sale, 'in_progress', note);
      if ('refused' in marked) return refusedAnswer(marked.refused);
      await store.started(orderId, note, now);
      return answer(200, { ok: true, done: WORDS.start.done });
    }
    case 'deliver': {
      if (order.deliveredAt) return problem(409, 'changed', PROBLEMS.changed);
      const link = linkOf(form);
      if (link === 'bad') return problem(422, 'bad-link', PROBLEMS['bad-link']);
      const file = await fileOf(form);
      if (file instanceof Response) return file;
      if (!file && !link && !note)
        return problem(
          422,
          'nothing-to-deliver',
          PROBLEMS['nothing-to-deliver']
        );
      const bucket = file ? await input.bucket() : null;
      const put = file ? await putFile(bucket!, file) : null;
      const drop = async () => {
        if (put) await bucket!.delete(serviceFileKey(put.id));
      };
      const marked = await markLine(work, sale, 'fulfilled', note);
      if ('refused' in marked) {
        await drop();
        return refusedAnswer(marked.refused);
      }
      const delivery = { note, link, file: put };
      if (!(await store.delivered(orderId, delivery, now))) {
        // Delivered by another press at the same moment: the first stands.
        await drop();
        return problem(409, 'changed', PROBLEMS.changed);
      }
      input.later(() =>
        tellBuyer(
          env,
          input.mail,
          siteId,
          { ...order, deliveryNote: note },
          buyer,
          { kind: 'ready' }
        )
      );
      return answer(200, { ok: true, done: WORDS.deliver.done });
    }
    case 'replace': {
      if (!order.deliveredAt || !order.file)
        return problem(409, 'changed', PROBLEMS.changed);
      if (order.fileReplaced) return problem(409, 'used', WORDS.replace.used);
      const file = await fileOf(form);
      if (file instanceof Response) return file;
      if (!file) return problem(422, 'empty-file', PROBLEMS['empty-file']);
      const bucket = await input.bucket();
      const put = await putFile(bucket, file);
      if (!(await store.replacedFile(orderId, put, now))) {
        await bucket.delete(serviceFileKey(put.id));
        return problem(409, 'used', WORDS.replace.used);
      }
      await bucket.delete(serviceFileKey(order.file.id));
      return answer(200, { ok: true, done: WORDS.replace.done });
    }
    case 'charge': {
      if (!sale.rest) return problem(409, 'changed', PROBLEMS.changed);
      const charged = await chargeRest(work, sale);
      if ('refused' in charged) return refusedAnswer(charged.refused);
      if (charged.result === 'failed') {
        const { amount } = sale.rest;
        input.later(() =>
          tellBuyer(env, input.mail, siteId, order, buyer, {
            kind: 'rest',
            amount,
            currency: sale.detail.currency,
          })
        );
      }
      return answer(200, {
        ok: charged.result !== 'failed',
        result: charged.result,
        done: WORDS.charge[charged.result],
      });
    }
    case 'decline': {
      if (form.get('confirmed') !== 'true')
        return problem(400, 'confirm', PROBLEMS.confirm);
      if (order.deliveredAt) return problem(409, 'changed', PROBLEMS.changed);
      const refunded = await refundAll(work, sale, note);
      if ('refused' in refunded)
        return refunded.some
          ? problem(502, 'some-refunded', PROBLEMS['some-refunded'])
          : refusedAnswer(refunded.refused);
      await store.declined(orderId, note, now);
      input.later(() =>
        tellBuyer(
          env,
          input.mail,
          siteId,
          { ...order, declineNote: note },
          buyer,
          { kind: 'declined' }
        )
      );
      return answer(200, { ok: true, done: WORDS.decline.done });
    }
  }
}
