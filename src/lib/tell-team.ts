// Sends a page's team notices (src/lib/team-notices.ts), and the same step as
// an event to the owner's other apps (src/lib/event-sends.ts), once the person
// who pressed the button has their answer. Server code only.
import { after } from 'next/server';
import { bbWrites, currentSessionId } from '@/lib/buildbase';
import { eventSendsOn, sendEvent } from '@/lib/event-sends';
import { pageSend } from '@/lib/event-sources';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';
import { type TeamNotice, teamNoticesOn, tellTeam } from '@/lib/team-notices';

interface Told {
  workspaceId: string;
  /** The Buildbase user id of whoever did it. */
  by: string;
  notice: TeamNotice;
}

/** Tells the team later, as `sessionId`. */
export function tellTeamAs(sessionId: string, told: Told) {
  sendPageEvent(told);
  if (!teamNoticesOn()) return;
  after(() => tellTeam({ ...told, appUrl }, bbWrites.withSession(sessionId)));
}

/**
 * Tells the team later, as the signed-in person. Their session is read now,
 * since a page being drawn can't read it afterwards. Never throws: what they
 * did is done, whoever hears about it.
 */
export async function tellTeamLater(told: Told) {
  if (!teamNoticesOn()) return sendPageEvent(told);
  try {
    const sessionId = await currentSessionId();
    if (sessionId) tellTeamAs(sessionId, told);
    else sendPageEvent(told);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'A team notice was not sent',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
  }
}

/** Sends the step to the owner's other apps later, if any asked for it. */
function sendPageEvent({ workspaceId, notice }: Told) {
  const event = pageSend(notice);
  if (!event || !eventSendsOn()) return;
  after(async () => {
    const db = await database();
    const site = await db
      .prepare('SELECT id FROM sites WHERE workspace_id = ?1')
      .bind(workspaceId)
      .first<{ id: string }>();
    if (site)
      await sendEvent(db, { appUrl }, site.id, event, crypto.randomUUID());
  });
}
