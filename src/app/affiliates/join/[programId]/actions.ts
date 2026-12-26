'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/buildbase';
import { isGuest } from '@/lib/guest';
import { joinRefusalFrom } from '@/lib/selling/affiliate-page';
import { fanAgreements } from '@/lib/selling/affiliate-terms';
import {
  isProgramId,
  joinProgramPath,
  livePageOfProgram,
} from '@/lib/selling/owner-affiliates';
import { refuseAgentHeaders } from '@/lib/selling/person-only';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { database, keepBeforeAgreeing } from '@/lib/sites';
import { asFan } from './reads';
import { fanTermsFor, fanTermsNow } from './terms';

/**
 * A fan joins one page's program (app#1018): they agree to the terms, where
 * they haven't for this program, and Buildbase makes them its affiliate.
 * The signed-in person alone, never an AI agent, and only while the page is
 * live. Nothing from the form is trusted but the tick, the code they'd like
 * and what the page showed, which must still be what is published now.
 */
export async function joinProgram(form: FormData) {
  const asked = await headers();
  refuseAgentHeaders(asked);
  const user = await requireUser();
  const programId = String(form.get('programId') ?? '');
  if (!ownerAffiliatesOn(process.env) || !isProgramId(programId)) redirect('/');
  const path = joinProgramPath(programId);
  if (isGuest(user)) redirect(path);
  const db = await database();
  if (!(await livePageOfProgram(db, programId))) redirect(path);

  const terms = await fanTermsFor(user.id, programId);
  if (!terms) redirect(path);
  if (terms !== 'agreed') {
    const outcome = await fanAgreements(db)
      .agree({
        actor: { userId: user.id, via: 'dashboard' },
        programId,
        given: {
          ticked: form.get('agree') === 'yes',
          version: String(form.get('version') ?? ''),
          textHash: String(form.get('textHash') ?? ''),
        },
        shown: fanTermsNow,
        country: asked.get('cf-ipcountry'),
        keep: keepBeforeAgreeing,
      })
      .catch(() => 'failed' as const);
    if (outcome !== 'agreed') redirect(`${path}?said=${outcome}`);
  }

  const code = String(form.get('code') ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 40);
  const api = await asFan();
  const refused = api
    ? await api.join({ programId, ...(code ? { code } : {}) }).then(
        () => null,
        (error: unknown) => {
          const why = joinRefusalFrom(error);
          if (why === 'failed')
            console.error(
              JSON.stringify({
                message: 'A fan could not join a program',
                status: (error as { status?: number }).status ?? null,
              })
            );
          return why;
        }
      )
    : 'failed';
  redirect(refused ? `${path}?said=${refused}` : path);
}
