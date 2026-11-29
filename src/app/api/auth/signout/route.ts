// Signs out of the app and levuche.com together: ends the session at
// Buildbase, then clears the cookie the two sites share. The Buildbase
// provider revokes the session from the browser before it calls this, but
// clears the browser's state even when that fails, so the session is ended
// here too (idempotent).
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { endSession, SESSION_COOKIE_NAME } from '@/lib/buildbase';
import { authRateLimited } from '@/lib/rate-limit';
import { writeSessionCookie } from '@/lib/session-cookie';

export async function POST(request: NextRequest) {
  const refused =
    refuseCrossSiteAuthPost(request) ??
    (await authRateLimited(request, 'signout'));
  if (refused) return refused;
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sessionId) await endSession(sessionId);
  const response = NextResponse.json({ success: true });
  writeSessionCookie(response, request, '');
  return response;
}
