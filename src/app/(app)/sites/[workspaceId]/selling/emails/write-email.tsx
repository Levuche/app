'use client';

import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/app-ui/button';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { SelectField, TextArea, TextField } from '@/components/app-ui/field';
import {
  BODY_MAX,
  checkBuyerEmail,
  EMAILS_PER_DAY,
  EMAILS_PER_MONTH,
  PEOPLE_MAX,
  SUBJECT_MAX,
} from '@/lib/selling/buyer-emails';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import {
  type BuyerEmailAnswer,
  sendBuyerEmail,
  testBuyerEmail,
} from './actions';

const WORDS = CREATOR_SELLING_WORDS.buyerEmails;

/** Who an email can go to: everyone (`itemId` empty), or one product's. */
export interface Audience {
  itemId: string;
  title: string | null;
  people: number;
}

/**
 * Writing an email to buyers: who, the subject and the message, a test to
 * the person writing, and Send, which asks once more with the number of
 * people. What's typed stays until it has been queued.
 */
export function WriteEmail({
  workspaceId,
  live,
  audiences,
  note,
}: {
  workspaceId: string;
  /** Only a live page sends; a test can go before. */
  live: boolean;
  audiences: Audience[];
  note: string | null;
}) {
  const confirm = useRef<HTMLDialogElement>(null);
  const [itemId, setItemId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [answer, setAnswer] = useState<BuyerEmailAnswer | null>(null);
  const [doing, setDoing] = useState<'test' | 'send' | null>(null);
  const [busy, start] = useTransition();
  const chosen = audiences.find((one) => one.itemId === itemId) ?? audiences[0];
  const errors = answer?.errors ?? {};
  const said = (problem: keyof typeof WORDS.problems | undefined) =>
    problem ? WORDS.problems[problem] : undefined;

  /** What's wrong is said before asking anyone; the server checks again. */
  const fine = () => {
    const checked = checkBuyerEmail({ subject, body });
    setAnswer(
      checked.errors
        ? { ok: false, message: WORDS.refused.fix, errors: checked.errors }
        : null
    );
    return !checked.errors;
  };

  const act = (what: 'test' | 'send') => {
    const form = new FormData();
    form.set('workspaceId', workspaceId);
    form.set('subject', subject);
    form.set('body', body);
    form.set('itemId', chosen.itemId);
    form.set('people', String(chosen.people));
    setDoing(what);
    start(async () => {
      const next = await (what === 'test' ? testBuyerEmail : sendBuyerEmail)(
        form
      ).catch(() => ({ ok: false, message: WORDS.refused.failed }));
      confirm.current?.close();
      setAnswer(next);
      setDoing(null);
      if (what === 'send' && next.ok) {
        setSubject('');
        setBody('');
      }
    });
  };

  return (
    <div className="flex flex-col gap-4" data-write-email>
      <SelectField
        label={WORDS.who}
        hint={[WORDS.whoHint(PEOPLE_MAX), note].filter(Boolean).join(' ')}
        value={chosen.itemId}
        disabled={busy}
        onChange={(event) => setItemId(event.target.value)}
      >
        {audiences.map((one) => (
          <option key={one.itemId} value={one.itemId}>
            {one.title === null
              ? WORDS.everyone(one.people)
              : WORDS.product(one.title, one.people)}
          </option>
        ))}
      </SelectField>
      <TextField
        label={WORDS.subject}
        value={subject}
        disabled={busy}
        error={said(errors.subject)}
        count={{ used: subject.length, max: SUBJECT_MAX }}
        onChange={(event) => setSubject(event.target.value)}
      />
      <TextArea
        label={WORDS.body}
        rows={10}
        value={body}
        disabled={busy}
        hint={WORDS.bodyHint}
        error={said(errors.body)}
        count={{ used: body.length, max: BODY_MAX }}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          loading={busy && doing === 'test'}
          disabled={busy}
          onClick={() => fine() && act('test')}
          data-email-test
        >
          {WORDS.test}
        </Button>
        {live ? (
          <Button
            look="primary"
            disabled={busy || chosen.people === 0}
            onClick={() => fine() && confirm.current?.showModal()}
            data-email-send
          >
            {WORDS.send}
          </Button>
        ) : null}
      </div>
      <p
        role="status"
        data-email-answer=""
        data-clarity-mask="true"
        className={`m-0 empty:hidden ${answer?.ok === false ? 'text-lv-danger' : ''}`}
      >
        {answer?.message ?? ''}
      </p>
      <ConfirmDialog
        ref={confirm}
        id="send-buyer-email"
        title={WORDS.confirm.title}
        confirm={WORDS.confirm.button}
        cancel={WORDS.confirm.cancel}
        busy={busy && doing === 'send'}
        onConfirm={() => act('send')}
      >
        <p className="m-0">{WORDS.confirm.people(chosen.people)}</p>
        <p className="m-0">{WORDS.confirm.undo}</p>
        <p className="m-0">
          {WORDS.confirm.limit(EMAILS_PER_DAY, EMAILS_PER_MONTH)}
        </p>
      </ConfirmDialog>
    </div>
  );
}
