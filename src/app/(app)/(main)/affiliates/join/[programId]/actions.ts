'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { refuseAgentHeaders } from '@/lib/selling/person-only';
import { requireUser } from '@/lib/buildbase';
import { fanAgreements } from '@/lib/selling/affiliate-terms';
import { isProgramId, joinProgramPath } from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { database } from '@/lib/sites';
import { fanTermsNow } from './terms';

/**
 * A fan agrees to the terms for one program, before joining it (app#1018).
 * The signed-in person alone, never an AI agent. Nothing from the form is
 * trusted but the tick and what the page showed, which must still be what
 * is published now.
 */
export async function agreeToJoin(form: FormData) {
  const asked = await headers();
  refuseAgentHeaders(asked);
  const user = await requireUser();
  const programId = String(form.get('programId') ?? '');
  if (!ownerAffiliatesOn(process.env) || !isProgramId(programId))
    redirect('/affiliates');
  const outcome = await fanAgreements(await database())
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
    })
    .catch(() => 'failed' as const);
  const path = joinProgramPath(programId);
  redirect(outcome === 'agreed' ? path : `${path}?said=${outcome}`);
}
