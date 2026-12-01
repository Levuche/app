'use server';

import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { after } from 'next/server';
import { isHandle } from '@/lib/handle';
import {
  claimReportAlert,
  fileReport,
  releaseReportAlert,
  isReportReason,
  type ReportReason,
  visitorKey,
} from '@/lib/moderation';
import { alertConfig, alertMessage, sendReportAlert } from '@/lib/report-alert';
import { database } from '@/lib/sites';

/**
 * A visitor's report of a creator site (#33). No account needed; how often
 * one visitor can report is limited by a daily key made from their address
 * (src/lib/moderation.ts). On Cloudflare the address is the one Cloudflare
 * saw, which a visitor can't set. Once the report is saved, the team may
 * get an email about it (src/lib/report-alert.ts), after the visitor's
 * answer, so a slow or failed email never holds up or loses a report.
 */
export async function sendReport(form: FormData) {
  const handle = String(form.get('handle') ?? '').toLowerCase();
  if (!isHandle(handle)) notFound();
  const reason = form.get('reason');
  if (!isReportReason(reason)) redirect(`/report/${handle}?done=no-reason`);
  const details = String(form.get('details') ?? '').trim();
  const path = String(form.get('path') ?? '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();

  const ask = await headers();
  const address =
    ask.get('cf-connecting-ip') ??
    ask.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const done = await fileReport(await database(), {
    handle,
    path,
    reason,
    details: details || null,
    visitor: await visitorKey(address),
  });
  if (done === 'sent') after(() => alertTeam(handle, reason));
  redirect(`/report/${handle}?done=${done}`);
}

/** Emails the team about the first report on a site today, if alerts are on. */
async function alertTeam(handle: string, reason: ReportReason) {
  const config = alertConfig();
  if (!config) return;
  const day = new Date().toISOString().slice(0, 10);
  const db = await database();
  let claim: Awaited<ReturnType<typeof claimReportAlert>>;
  try {
    claim = await claimReportAlert(db, handle, day, config.perDay);
  } catch {
    console.error('report-alert-failed', 'claim');
    return;
  }
  if (!claim) return;
  const sent = await sendReportAlert(
    config,
    alertMessage({
      handle,
      reason,
      openReports: claim.openReports,
      appUrl: config.appUrl,
    }),
    `report-${claim.siteId}-${day}`
  );
  if (!sent)
    await releaseReportAlert(db, claim.siteId, day).catch(() => {
      console.error('report-alert-failed', 'release');
    });
}
