'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { box, FieldFrame } from '@/components/app-ui/field';
import { useToast } from '@/components/app-ui/toast';
import { megabytes } from '@/lib/pictures';
import {
  DELIVERY_ACCEPT,
  DELIVERY_KINDS,
  DELIVERY_MAX_BYTES,
} from '@/lib/selling/delivery-file';
import type { RequestAction } from '@/lib/selling/request-actions';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.requests;
/** A note's most characters, as the route and Buildbase hold it to. */
const NOTE_MAX = 500;

/**
 * The work on one request (#395): Start, Deliver, Replace the file, Charge
 * the rest and Turn down. Each is a form posted to the request's route by
 * the person signed in, which checks everything again; what shows here only
 * follows how the request stood when the page was drawn.
 */
export function RequestWork({
  workspaceId,
  orderId,
  started,
  delivered,
  file,
  rest,
  refundable,
}: {
  workspaceId: string;
  orderId: string;
  started: boolean;
  delivered: boolean;
  file: { name: string; replaced: boolean } | null;
  /** The rest of a deposit, written as money. */
  rest: { amount: string; failed: boolean } | null;
  /** What turning it down sends back, written as money. */
  refundable: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<RequestAction | null>(null);
  const [problem, setProblem] = useState<{
    action: RequestAction;
    message: string;
  } | null>(null);
  const [declining, setDeclining] = useState(false);

  const send =
    (action: RequestAction) => async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget);
      form.set('action', action);
      setBusy(action);
      setProblem(null);
      try {
        const answer = await fetch(
          `/api/sites/${workspaceId}/requests/${orderId}`,
          { method: 'POST', body: form }
        );
        const body = (await answer.json().catch(() => ({}))) as {
          ok?: boolean;
          done?: string;
          message?: string;
        };
        if (!answer.ok)
          setProblem({
            action,
            message: body.message ?? WORDS.problems.unavailable,
          });
        else {
          if (body.ok) toast.show(body.done ?? '');
          else setProblem({ action, message: body.done ?? '' });
          router.refresh();
        }
      } catch {
        setProblem({ action, message: WORDS.problems.unavailable });
      } finally {
        setBusy(null);
      }
    };

  const form = (
    action: RequestAction,
    title: string,
    lead: string | null,
    children: ReactNode
  ) => (
    <form
      onSubmit={(event) => void send(action)(event)}
      className="border-lv-line flex flex-col gap-4 border-t pt-5 first:border-t-0 first:pt-0"
      data-request-action={action}
      aria-label={title}
    >
      <div className="flex flex-col gap-1">
        <h4 className="text-app-body m-0 font-semibold">{title}</h4>
        {lead ? <p className="text-lv-text-2 m-0">{lead}</p> : null}
      </div>
      {children}
      {problem?.action === action ? (
        <p role="alert" className="text-lv-danger m-0">
          {problem.message}
        </p>
      ) : null}
    </form>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6" data-request-work>
      {!started && !delivered
        ? form(
            'start',
            WORDS.start.title,
            WORDS.start.lead,
            <>
              <Note label={WORDS.start.note} />
              <Button
                type="submit"
                look="primary"
                loading={busy === 'start'}
                className="self-start"
              >
                {WORDS.start.button}
              </Button>
            </>
          )
        : null}

      {rest
        ? form(
            'charge',
            WORDS.charge.title,
            rest.failed
              ? WORDS.charge.failedLead(rest.amount)
              : WORDS.charge.lead(rest.amount),
            <Button
              type="submit"
              loading={busy === 'charge'}
              className="self-start"
            >
              {rest.failed
                ? WORDS.charge.again
                : WORDS.charge.button(rest.amount)}
            </Button>
          )
        : null}

      {!delivered
        ? form(
            'deliver',
            WORDS.deliver.title,
            WORDS.deliver.lead,
            <>
              {rest ? (
                <p className="m-0" data-request-rest-first>
                  {WORDS.deliver.restFirst(rest.amount)}
                </p>
              ) : null}
              <FileBox />
              <LinkBox />
              <Note label={WORDS.deliver.note} />
              <Button
                type="submit"
                look={started ? 'primary' : 'secondary'}
                loading={busy === 'deliver'}
                className="self-start"
              >
                {WORDS.deliver.button}
              </Button>
            </>
          )
        : null}

      {delivered && file ? (
        file.replaced ? (
          <p className="text-lv-text-2 m-0">{WORDS.replace.used}</p>
        ) : (
          form(
            'replace',
            WORDS.replace.title,
            WORDS.replace.lead,
            <>
              <FileBox required />
              <Button
                type="submit"
                loading={busy === 'replace'}
                className="self-start"
              >
                {WORDS.replace.button}
              </Button>
            </>
          )
        )
      ) : null}

      {!delivered ? (
        declining ? (
          form(
            'decline',
            WORDS.decline.title,
            WORDS.decline.lead(refundable),
            <>
              <input type="hidden" name="confirmed" value="true" />
              <Note label={WORDS.decline.note} />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy === 'decline'}
                  onClick={() => setDeclining(false)}
                >
                  {WORDS.decline.cancel}
                </Button>
                <Button
                  type="submit"
                  look="danger-fill"
                  loading={busy === 'decline'}
                  data-request-refund
                >
                  {WORDS.decline.confirm(refundable)}
                </Button>
              </div>
            </>
          )
        ) : (
          <div className="border-lv-line border-t pt-5">
            <Button onClick={() => setDeclining(true)} data-request-decline>
              {WORDS.decline.start}
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}

function Note({ label }: { label: string }) {
  const id = useId();
  return (
    <FieldFrame id={id} frame={{ label }}>
      <textarea
        id={id}
        name="note"
        rows={3}
        maxLength={NOTE_MAX}
        className={box}
      />
    </FieldFrame>
  );
}

function LinkBox() {
  const id = useId();
  return (
    <FieldFrame
      id={id}
      frame={{ label: WORDS.deliver.link, hint: WORDS.deliver.linkHint }}
    >
      <input
        id={id}
        name="link"
        type="url"
        maxLength={2000}
        placeholder="https://"
        aria-describedby={`${id}-hint`}
        className={box}
      />
    </FieldFrame>
  );
}

function FileBox({ required = false }: { required?: boolean }) {
  const id = useId();
  return (
    <FieldFrame
      id={id}
      frame={{
        label: WORDS.deliver.file,
        hint: WORDS.deliver.fileHint(
          megabytes(DELIVERY_MAX_BYTES),
          DELIVERY_KINDS
        ),
      }}
    >
      <input
        id={id}
        name="file"
        type="file"
        accept={DELIVERY_ACCEPT}
        required={required}
        aria-describedby={`${id}-hint`}
        className={box}
      />
    </FieldFrame>
  );
}
