// Sends a page's team notices (src/lib/team-notices.ts) once the person who
// pressed the button has their answer. Server code only.
import { after } from 'next/server';
import { bbWrites, currentSessionId } from '@/lib/buildbase';
import { appUrl } from '@/lib/site';
import { type TeamNotice, teamNoticesOn, tellTeam } from '@/lib/team-notices';

interface Told {
  workspaceId: string;
  /** The Buildbase user id of whoever did it. */
  by: string;
  notice: TeamNotice;
}

/** Tells the team later, as `sessionId`. */
export function tellTeamAs(sessionId: string, told: Told) {
  if (!teamNoticesOn()) return;
  after(() => tellTeam({ ...told, appUrl }, bbWrites.withSession(sessionId)));
}

/**
 * Tells the team later, as the signed-in person. Their session is read now,
 * since a page being drawn can't read it afterwards. Never throws: what they
 * did is done, whoever hears about it.
 */
export async function tellTeamLater(told: Told) {
  if (!teamNoticesOn()) return;
  try {
    const sessionId = await currentSessionId();
    if (sessionId) tellTeamAs(sessionId, told);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'A team notice was not sent',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
  }
}
