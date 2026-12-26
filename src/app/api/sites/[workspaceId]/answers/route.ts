// The Answers tab's Download CSV: every answer the tab's filter matches
// (not just the page shown), as CSV. Answers are the page's audience, so
// exporting them is app:audience:manage, the owner and admins
// (docs/ROLES.md); anyone else gets 403 with the WHO_CAN line. A GET, so
// the browser downloads it as a file; it changes nothing.
import { type NextRequest, NextResponse } from 'next/server';
import { readAnswerQuery, sectionNames } from '@/lib/answers-view';
import { allFormAnswers, answerSections, answersCsv } from '@/lib/forms';
import { WHO_CAN } from '@/lib/permissions';
import { emailFirst } from '@/lib/guest';
import { database, getSite } from '@/lib/sites';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const access = await getSite((await params).workspaceId);
  const { site, allows } = access;
  if (!allows('manageAudience'))
    return NextResponse.json(
      { error: 'not_allowed', message: WHO_CAN.manageAudience },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  // A guest gives an email before anything leaves Levuche (#1276).
  const email = emailFirst(access, 'manageAudience');
  if (email)
    return NextResponse.json(
      { error: 'email_needed', message: email },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  const { filter } = readAnswerQuery(request.nextUrl.searchParams);
  const db = await database();
  const [answers, sections] = await Promise.all([
    allFormAnswers(db, site.id, filter),
    answerSections(db, site.id),
  ]);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(answersCsv(answers, sectionNames(sections)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${site.handle}-answers-${day}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
